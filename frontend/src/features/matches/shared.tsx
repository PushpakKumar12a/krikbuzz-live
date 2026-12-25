"use client";

import type { UseQueryResult } from "@tanstack/react-query";
import { RefreshCw } from "lucide-react";
import Image from "next/image";
import { useSyncExternalStore, type ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { statusLabel, type Match } from "./data";

export function SectionTitle({ as: Title = "h1", children }: { as?: "h1" | "h2"; children: ReactNode }) {
  return (
    <Title className="flex items-center gap-3 text-[clamp(26px,2.3vw,34px)] leading-[1.16] font-[750] tracking-[-.045em] min-[541px]:gap-[15px]">
      <span aria-hidden className="ml-[3px] h-[.79em] w-[11px] -skew-x-[16deg] border-x-4 border-accent" />
      {children}
    </Title>
  );
}

export function MatchStatus({ status }: { status: Match["status"] }) {
  return (
    <Badge variant="ghost" className={cn(
      "h-7 gap-1.5 rounded-full bg-current/10 px-2.5 font-[750]",
      { scheduled: "text-upcoming", live: "text-destructive", completed: "text-muted-foreground" }[status],
    )}>
      <span aria-hidden className="size-[7px] rounded-full bg-current" />
      {statusLabel[status]}
    </Badge>
  );
}

export function MatchNotice({ children, compact }: { children: ReactNode; compact?: boolean }) {
  return (
    <Card role="status" className={cn(
      "flex-row flex-wrap items-center justify-center gap-3 rounded-[18px] border border-border text-center text-base text-muted-foreground ring-0",
      compact ? "mb-4 p-4" : "px-4 py-10",
    )}>
      {children}
    </Card>
  );
}

function subscribeToNetwork(update: () => void) {
  window.addEventListener("offline", update);
  window.addEventListener("online", update);
  return () => {
    window.removeEventListener("offline", update);
    window.removeEventListener("online", update);
  };
}

export function Crest({ name, className }: { name: string; className?: string }) {
  const blaze = name === "Bengaluru Blaze";
  return (
    <span className={cn("grid aspect-square w-[clamp(56px,5.4vw,80px)] flex-none place-items-center overflow-hidden", className)} aria-hidden>
      {blaze || name === "Mumbai Breakers" ? (
        <span className={cn("relative h-full w-[200%] justify-self-start", blaze && "-translate-x-1/2")}>
          <Image src="/crests.png" fill sizes="160px" alt="" />
        </span>
      ) : name.slice(0, 2).toUpperCase()}
    </span>
  );
}

export function DataView<T>({ query, label, children }: {
  query: UseQueryResult<T>;
  label: string;
  children: (data: T) => ReactNode;
}) {
  const online = useSyncExternalStore(subscribeToNetwork, () => navigator.onLine, () => true);
  const warning = !online || query.isPaused ? "You’re offline." : query.isError ? "Couldn’t load " + label + "." : null;
  if (query.isPending && !warning) {
    return (
      <Card role="status" className="gap-3 rounded-[18px] border border-border p-5 ring-0">
        <span className="text-sm font-medium text-muted-foreground">Loading {label}…</span>
        <div className="space-y-2.5">
          <Skeleton className="h-6 w-2/5" />
          <Skeleton className="h-12 w-full rounded-xl" />
          <Skeleton className="h-12 w-full rounded-xl" />
        </div>
      </Card>
    );
  }
  return <>
    {warning && (
      <MatchNotice compact>
        {warning} {query.data && "Showing the last available update."}
        {online && <Button variant="link" className="h-10 text-base font-bold text-accent" onClick={() => query.refetch()} disabled={query.isFetching}>
          <RefreshCw size={15} /> {query.isFetching ? "Trying…" : "Retry"}
        </Button>}
      </MatchNotice>
    )}
    {query.data !== undefined && children(query.data)}
  </>;
}
