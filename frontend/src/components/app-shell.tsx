"use client";

import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { useAppDispatch, useAppSelector } from "@/stores/hooks";
import { toggleTheme } from "@/stores/preferences.slice";

export function AppShell({ children }: { children: ReactNode }) {
  const theme = useAppSelector((state) => state.preferences.theme);
  const dispatch = useAppDispatch();

  return (
    <div
      className={`${theme === "dark" ? "dark" : ""} min-h-dvh bg-background text-foreground`}
      style={{ colorScheme: theme }}
    >
      <header className="border-b">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-4 px-5 py-4 sm:px-8">
          <span className="text-lg font-bold tracking-tight">Krikbuzz Live</span>
          <Button
            type="button"
            variant="outline"
            aria-pressed={theme === "dark"}
            onClick={() => dispatch(toggleTheme())}
          >
            Dark mode
          </Button>
        </div>
      </header>
      {children}
    </div>
  );
}
