"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { ApiError } from "@/lib/api";
import { readProfile, type Session } from "./auth";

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
  // Keep the bearer token in this tab's memory, outside persistent storage and Redux.
  const [session, setSession] = useState<Session | null>(null);

  useEffect(() => {
    if (!session) return;
    const controller = new AbortController();
    async function check(token: string) {
      try {
        await readProfile(token, controller.signal);
      } catch (error) {
        if (!controller.signal.aborted && error instanceof ApiError && error.status === 401) {
          setSession(null);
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
      signIn: setSession,
      updateUser: user => setSession(current => (current ? { ...current, user } : current)),
      signOut: () => setSession(null),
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
