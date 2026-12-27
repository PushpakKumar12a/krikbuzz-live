"use client";

import { CheckCircle2, AlertCircle, X } from "lucide-react";
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { ApiError } from "@/lib/api";
import { confirmEmailSession, logoutSession, readProfile, restoreSession, type Session } from "./auth";

interface Account {
  user: Session["user"] | null;
  token?: string;
  signIn: (session: Session) => void;
  updateUser: (user: Session["user"]) => void;
  signOut: () => void;
}
const AccountContext = createContext<Account | null>(null);

export function useAccount() {
  const account = useContext(AccountContext);
  if (!account) throw new Error("Missing account provider");
  return account;
}

type ConfirmBanner = { tone: "success" | "error"; message: string };
const confirmTypes = new Set(["signup", "email", "email_change"]);

export function AccountProvider({ children }: { children: ReactNode }) {
  // Keep the bearer token in memory (outside web storage/Redux); persist via HttpOnly cookies.
  const [session, setSession] = useState<Session | null>(null);
  const [banner, setBanner] = useState<ConfirmBanner | null>(null);
  const manualChange = useRef(false);

  useEffect(() => {
    const controller = new AbortController();
    const rawHash = window.location.hash;
    const params = rawHash.length > 1 ? new URLSearchParams(rawHash.slice(1)) : null;
    const hashType = params?.get("type") ?? "";
    const hashAccess = params?.get("access_token");
    const hashError = params?.get("error");

    if (hashAccess && confirmTypes.has(hashType)) {
      const hashRefresh = params?.get("refresh_token");
      const hashExpires = Number(params?.get("expires_in"));
      window.history.replaceState(
        window.history.state,
        "",
        window.location.pathname + window.location.search,
      );
      void (async () => {
        try {
          const confirmed = await confirmEmailSession(
            hashAccess,
            new AbortController().signal,
            hashRefresh,
            Number.isFinite(hashExpires) ? hashExpires : undefined,
          );
          if (!manualChange.current) {
            setSession(confirmed);
            setBanner({
              tone: "success",
              message:
                hashType === "email_change"
                  ? "Email address updated and confirmed."
                  : `Email confirmed! You’re now signed in as ${confirmed.user.name}.`,
            });
          }
        } catch {
          setBanner({
            tone: "error",
            message: "This confirmation link is invalid or has expired. Try logging in.",
          });
        }
      })();
      return;
    }

    if (hashError && hashType !== "recovery") {
      window.history.replaceState(
        window.history.state,
        "",
        window.location.pathname + window.location.search,
      );
      queueMicrotask(() => {
        if (!controller.signal.aborted) {
          setBanner({
            tone: "error",
            message: "This confirmation link is invalid or has expired. Try logging in or signing up again.",
          });
        }
      });
    }

    void (async () => {
      try {
        const restored = await restoreSession(controller.signal);
        if (!controller.signal.aborted && !manualChange.current) {
          setSession(restored);
        }
      } catch {
        // Stay signed out when no valid session cookie exists or refresh is unavailable.
      }
    })();
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (!session) return;
    const controller = new AbortController();
    async function check(token: string) {
      try {
        await readProfile(token, controller.signal);
      } catch (error) {
        if (!controller.signal.aborted && error instanceof ApiError && error.status === 401) {
          try {
            const refreshed = await restoreSession(controller.signal);
            if (!controller.signal.aborted) setSession(refreshed);
          } catch {
            if (!controller.signal.aborted) setSession(null);
          }
        }
      }
    }
    const refresh = () => { if (!document.hidden) void check(session.token); };
    window.addEventListener("focus", refresh);
    const interval = window.setInterval(refresh, 60_000);
    return () => {
      controller.abort();
      window.removeEventListener("focus", refresh);
      window.clearInterval(interval);
    };
  }, [session]);

  return (
    <AccountContext.Provider value={{
      user: session?.user ?? null,
      token: session?.token,
      signIn: next => {
        manualChange.current = true;
        setBanner(null);
        setSession(next);
      },
      updateUser: user => setSession(current => (current ? { ...current, user } : current)),
      signOut: () => {
        manualChange.current = true;
        setBanner(null);
        setSession(null);
        void logoutSession();
      },
    }}>
      {banner && (
        <div
          role={banner.tone === "error" ? "alert" : "status"}
          className={
            banner.tone === "success"
              ? "fixed top-16 left-1/2 z-50 flex w-[min(92vw,460px)] -translate-x-1/2 items-center gap-2.5 rounded-xl border border-primary/25 bg-card px-4 py-3 text-sm font-semibold text-foreground shadow-lg"
              : "fixed top-16 left-1/2 z-50 flex w-[min(92vw,460px)] -translate-x-1/2 items-center gap-2.5 rounded-xl border border-destructive/30 bg-card px-4 py-3 text-sm font-semibold text-destructive shadow-lg"
          }
        >
          {banner.tone === "success" ? (
            <CheckCircle2 aria-hidden className="size-4 shrink-0 text-primary" />
          ) : (
            <AlertCircle aria-hidden className="size-4 shrink-0 text-destructive" />
          )}
          <span className="min-w-0 flex-1">{banner.message}</span>
          <button
            type="button"
            aria-label="Dismiss message"
            onClick={() => setBanner(null)}
            className="grid size-7 shrink-0 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <X aria-hidden className="size-4" />
          </button>
        </div>
      )}
      {children}
    </AccountContext.Provider>
  );
}

// These links also appear when a protected match request rejects the current session.
export function useMatchLogin(id: string) {
  const { user, signOut } = useAccount();
  return { href: "/login?match=" + encodeURIComponent(id), onClick: user ? signOut : undefined };
}
