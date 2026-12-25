"use client";

import { RefreshCw, WifiOff } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";

export default function OfflinePage() {
  return (
    <section className="mx-auto my-12 max-w-lg rounded-[20px] border border-border bg-card p-6 text-center shadow-sm sm:p-10">
      <div className="mx-auto mb-4 grid size-14 place-items-center rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300">
        <WifiOff aria-hidden size={28} />
      </div>
      <h1 className="text-2xl font-bold tracking-tight">You&apos;re offline</h1>
      <p className="mt-2 text-sm text-muted-foreground">
        This page isn&apos;t available offline yet. Reconnect to see live scores, or open a match you viewed earlier to see its last cached scorecard.
      </p>
      <div className="mt-6 flex flex-wrap justify-center gap-3">
        <Button onClick={() => window.location.reload()}>
          <RefreshCw aria-hidden size={16} />
          Try again
        </Button>
        <Button variant="outline" asChild>
          <Link href="/matches/demo">Open demo match</Link>
        </Button>
        <Button variant="ghost" asChild>
          <Link href="/">Home</Link>
        </Button>
      </div>
    </section>
  );
}
