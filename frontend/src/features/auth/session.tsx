"use client";

import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { ApiError } from "@/lib/api";
import { logoutSession, readProfile, restoreSession, type Session } from "./auth";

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

export function AccountProvider({ children }: { children: ReactNode }) {
  // Keep the bearer token in memory (outside web storage/Redux); persist via HttpOnly cookies.
  const [session, setSession] = useState<Session | null>(null);
  const manualChange = useRef(false);

  useEffect(() => {
    const controller = new AbortController();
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
        setSession(next);
      },
      updateUser: user => setSession(current => (current ? { ...current, user } : current)),
      signOut: () => {
        manualChange.current = true;
        setSession(null);
        void logoutSession();
      },
    }}>
      {children}
    </AccountContext.Provider>
  );
}

// These links also appear when a protected match request rejects the current session.
export function useMatchLogin(id: string) {
  const { user, signOut } = useAccount();
  return { href: "/login?match=" + encodeURIComponent(id), onClick: user ? signOut : undefined };
}
