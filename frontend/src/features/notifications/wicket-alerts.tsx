"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Bell, BellOff } from "lucide-react";
import Link from "next/link";
import { useState, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import { useAccount } from "@/features/auth/session";
import { ApiError } from "@/lib/api";
import {
  fetchMatchNotificationStatus,
  fetchPushConfig,
  saveMatchNotificationPreference,
  serializeSubscription,
  unsubscribePushDevice,
  urlBase64ToUint8Array,
} from "./data";

function browserSupportsPush() {
  return (
    typeof window !== "undefined" &&
    "serviceWorker" in navigator &&
    "PushManager" in window &&
    "Notification" in window
  );
}

const noopSubscribe = () => () => {};

function usePushSupport() {
  const supported = useSyncExternalStore(noopSubscribe, browserSupportsPush, () => false);
  const browserPermission = useSyncExternalStore(
    noopSubscribe,
    () => (browserSupportsPush() ? Notification.permission : "default"),
    () => "default" as NotificationPermission,
  );
  return { supported, browserPermission };
}

export function WicketAlerts({ matchId }: { matchId: string }) {
  const { user, token, signOut } = useAccount();
  const queryClient = useQueryClient();
  const { supported, browserPermission } = usePushSupport();
  const [requestedPermission, setRequestedPermission] = useState<NotificationPermission | null>(
    null,
  );
  const permission = requestedPermission ?? browserPermission;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const configQuery = useQuery({
    queryKey: ["push-config"],
    queryFn: ({ signal }) => fetchPushConfig(signal),
    staleTime: 60_000,
  });

  const statusQuery = useQuery({
    queryKey: ["match-notifications", matchId, user?.id],
    enabled: !!user && !!token && !!configQuery.data?.configured,
    queryFn: ({ signal }) => fetchMatchNotificationStatus(matchId, token!, signal),
  });

  const configured = !!configQuery.data?.configured;
  const publicKey = configQuery.data?.public_key ?? null;
  const enabled = !!statusQuery.data?.enabled;
  const hasSubscriptions = (statusQuery.data?.subscriptions ?? 0) > 0;

  async function ensureSubscription(): Promise<PushSubscription> {
    const registration = await navigator.serviceWorker.ready;
    const existing = await registration.pushManager.getSubscription();
    if (existing) return existing;
    return registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(publicKey!),
    });
  }

  async function toggleAlerts() {
    if (!token || !publicKey) return;
    setBusy(true);
    setError(null);
    try {
      const nextEnabled = !enabled;
      if (nextEnabled) {
        const result = await Notification.requestPermission();
        setRequestedPermission(result);
        if (result !== "granted") {
          setError("Notification permission was not granted.");
          return;
        }
      }
      const sub = await ensureSubscription();
      const serialized = serializeSubscription(sub);
      if (!serialized) {
        setError("Browser returned an incomplete push subscription.");
        return;
      }
      const updated = await saveMatchNotificationPreference(
        matchId,
        token,
        serialized,
        nextEnabled,
      );
      queryClient.setQueryData(["match-notifications", matchId, user?.id], updated);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        signOut();
        setError("Session expired. Sign in again to manage wicket alerts.");
      } else if (err instanceof ApiError && err.status === 409) {
        setError("This browser subscription belongs to another account.");
      } else {
        setError("Could not update wicket alerts right now.");
      }
    } finally {
      setBusy(false);
    }
  }

  async function unsubscribeDevice() {
    if (!token) return;
    setBusy(true);
    setError(null);
    try {
      const registration = await navigator.serviceWorker.ready;
      const existing = await registration.pushManager.getSubscription();
      if (existing) {
        const endpoint = existing.endpoint;
        await existing.unsubscribe().catch(() => false);
        await unsubscribePushDevice(token, endpoint);
      }
      await queryClient.invalidateQueries({ queryKey: ["match-notifications", matchId, user?.id] });
    } catch {
      setError("Could not unsubscribe this device right now.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      aria-label="Wicket notifications"
      className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-border bg-card px-4 py-3 text-sm"
    >
      <div className="flex items-center gap-2 font-semibold">
        {enabled ? (
          <Bell aria-hidden size={16} className="text-primary" />
        ) : (
          <BellOff aria-hidden size={16} className="text-muted-foreground" />
        )}
        <span>Wicket alerts</span>
        {error && (
          <span role="alert" className="text-xs font-medium text-destructive">
            {error}
          </span>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {!supported ? (
          <span className="text-xs text-muted-foreground">Unsupported in this browser</span>
        ) : configQuery.isPending ? (
          <span className="text-xs text-muted-foreground">Checking alerts…</span>
        ) : !configured ? (
          <span className="text-xs text-muted-foreground">Unavailable (not configured)</span>
        ) : !user ? (
          <Button variant="outline" size="sm" asChild>
            <Link href={"/login?match=" + encodeURIComponent(matchId)}>
              Log in for wicket alerts
            </Link>
          </Button>
        ) : permission === "denied" ? (
          <span className="text-xs text-muted-foreground">Blocked in browser settings</span>
        ) : (
          <>
            <Button
              variant={enabled ? "secondary" : "outline"}
              size="sm"
              disabled={busy || statusQuery.isPending}
              aria-pressed={enabled}
              onClick={() => void toggleAlerts()}
            >
              {busy ? "Saving…" : enabled ? "Wicket alerts on" : "Enable wicket alerts"}
            </Button>
            {hasSubscriptions && (
              <Button
                variant="ghost"
                size="sm"
                disabled={busy}
                onClick={() => void unsubscribeDevice()}
              >
                Unsubscribe device
              </Button>
            )}
          </>
        )}
      </div>
    </section>
  );
}
