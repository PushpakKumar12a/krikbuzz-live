"use client";

import { Download, WifiOff, X } from "lucide-react";
import { useEffect, useState, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";

interface InstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

function subscribeOnline(callback: () => void) {
  window.addEventListener("online", callback);
  window.addEventListener("offline", callback);
  return () => {
    window.removeEventListener("online", callback);
    window.removeEventListener("offline", callback);
  };
}

export function useOnlineStatus() {
  return useSyncExternalStore(
    subscribeOnline,
    () => navigator.onLine,
    () => true,
  );
}

export function PwaRegister() {
  const online = useOnlineStatus();
  const [installPrompt, setInstallPrompt] = useState<InstallPromptEvent | null>(null);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    if (process.env.NODE_ENV === "production" && "serviceWorker" in navigator) {
      navigator.serviceWorker
        .register("/sw.js", { scope: "/" })
        .then(() => navigator.serviceWorker.ready)
        .then(registration => {
          const worker = registration.active;
          if (!worker) return;
          const assets = performance
            .getEntriesByType("resource")
            .map(entry => entry.name)
            .filter(name => name.startsWith(window.location.origin + "/_next/static/"));
          worker.postMessage({ type: "CACHE_PAGE", path: window.location.pathname, assets });
        })
        .catch(() => {
          // Ignore registration errors so unsupported or restricted contexts still score normally.
        });
    }

    const onBeforeInstall = (event: Event) => {
      event.preventDefault();
      setInstallPrompt(event as InstallPromptEvent);
    };
    const onInstalled = () => setInstallPrompt(null);

    window.addEventListener("beforeinstallprompt", onBeforeInstall);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onBeforeInstall);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  async function install() {
    if (!installPrompt) return;
    await installPrompt.prompt();
    const { outcome } = await installPrompt.userChoice;
    if (outcome === "accepted") setInstallPrompt(null);
    else setDismissed(true);
  }

  return (
    <>
      {!online && (
        <div
          role="status"
          aria-live="polite"
          className="border-b border-amber-500/30 bg-amber-500/15 px-4 py-2 text-center text-xs font-semibold text-amber-950 dark:text-amber-100"
        >
          <span className="inline-flex items-center gap-1.5">
            <WifiOff aria-hidden size={14} />
            You&apos;re offline — cached scorecards stay available and sync automatically once connected.
          </span>
        </div>
      )}
      {installPrompt && !dismissed && (
        <div
          role="region"
          aria-label="Install app"
          className="fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom))] left-4 z-40 flex items-center gap-2 rounded-full border border-border bg-card py-1.5 pr-2 pl-3 text-sm font-semibold text-foreground shadow-lg md:bottom-4"
        >
          <Button size="sm" onClick={() => void install()} className="h-8 rounded-full px-3">
            <Download aria-hidden size={14} />
            Install app
          </Button>
          <button
            type="button"
            aria-label="Dismiss install prompt"
            onClick={() => setDismissed(true)}
            className="grid size-7 place-items-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <X aria-hidden size={14} />
          </button>
        </div>
      )}
    </>
  );
}
