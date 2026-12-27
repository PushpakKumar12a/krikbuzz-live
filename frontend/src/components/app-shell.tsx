"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { Footer } from "@/components/footer";
import { Header } from "@/components/header";
import { MobileBottomNav } from "@/components/mobile-nav";
import { PwaRegister } from "@/components/pwa-register";
import { cn } from "@/lib/utils";
import { AccountProvider } from "@/features/auth/session";
import { useAppDispatch, useAppSelector } from "@/stores/hooks";
import { setTheme } from "@/stores/preferences.slice";

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const isAuthPage = ["/login", "/signup", "/forgot-password", "/reset-password"].includes(pathname);
  const hideFooter = isAuthPage || pathname === "/settings";
  const [client] = useState(() => new QueryClient({
    defaultOptions: { queries: { staleTime: 30000, retry: 1, refetchOnReconnect: "always" } },
  }));
  const theme = useAppSelector(state => state.preferences.theme);
  const dispatch = useAppDispatch();

  useEffect(() => {
    try {
      const saved = localStorage.getItem("krikbuzz-theme");
      if (saved === "light" || saved === "dark") dispatch(setTheme(saved));
    } catch { /* Use the default theme. */ }
  }, [dispatch]);

  return (
    <QueryClientProvider client={client}>
      <AccountProvider>
        <div id="top" className={cn(
          "flex min-h-dvh flex-col bg-background font-sans text-foreground [&_button:enabled]:cursor-pointer [&_a:focus-visible]:outline-3 [&_a:focus-visible]:outline-offset-3 [&_a:focus-visible]:outline-ring",
          !isAuthPage && theme === "dark" ? "dark scheme-dark" : "scheme-light",
        )}>
          <a className="fixed top-2 left-2 z-20 -translate-y-[150%] bg-card p-3 focus:translate-y-0" href="#main">Skip to content</a>
          {!isAuthPage && <Header />}
          {!isAuthPage && <PwaRegister />}
          <main id="main" className={isAuthPage ? "grid min-h-svh flex-1 place-items-center bg-[#f3f6fa] px-[4%] py-[22px] min-[801px]:px-[5%] min-[801px]:py-[clamp(24px,5svh,64px)] short-desktop:py-6" : pathname === "/" || pathname.startsWith("/matches/") ? "flex-1" : cn("mx-auto w-[92%] max-w-[1360px] flex-1 py-8", pathname === "/settings" && "pb-[calc(5.25rem+env(safe-area-inset-bottom))] md:pb-8")}>{children}</main>
          {!hideFooter && <Footer reserveFabSpace={pathname.startsWith("/matches/")} />}
          {!isAuthPage && <MobileBottomNav />}
        </div>
      </AccountProvider>
    </QueryClientProvider>
  );
}
