"use client";

import { Radio, RefreshCw, WifiOff } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { watchFeed } from "@/lib/realtime/websocket-client";
import { cn } from "@/lib/utils";
import { useAppSelector, useAppStore } from "@/stores/hooks";
import type { Match } from "./data";

const labels = {
  connecting: "Connecting…",
  catchingUp: "Catching up…",
  connected: "Live",
  reconnecting: "Reconnecting…",
  offline: "Offline",
};

export function MatchFeed({ match }: { match: Match }) {
  const store = useAppStore();
  const [initialSeq] = useState(match.last_seq);
  const watcher = useRef<ReturnType<typeof watchFeed> | null>(null);
  const feed = useAppSelector(state => state.realtime);
  const status = feed.matchId === match.id ? feed.status : "connecting";
  const ball = feed.matchId === match.id ? feed.latest : null;

  useEffect(() => {
    const connection = watchFeed(store, match.id, initialSeq);
    watcher.current = connection;
    return () => {
      connection.stop();
      watcher.current = null;
    };
  }, [store, match.id, initialSeq]);

  useEffect(() => {
    watcher.current?.observe(match.last_seq);
  }, [match.last_seq]);

  const connected = status === "connected";
  const Icon = connected ? Radio : status === "offline" ? WifiOff : RefreshCw;
  return (
    <section aria-label="Match updates" className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-muted/35 px-4 py-3">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 tabular-nums">
        {ball ? <>
          <span className="text-sm font-bold tracking-wide">{ball.batting_team}</span>
          <strong className="text-2xl tracking-tight">{ball.score.runs}/{ball.score.wickets}</strong>
          <span className="text-sm text-muted-foreground">{ball.score.overs} overs</span>
          <span className="text-xs text-muted-foreground">Innings {ball.innings}</span>
        </> : <span className="text-sm text-muted-foreground">Waiting for the score</span>}
      </div>
      <div role="status" className={cn("flex items-center gap-2 text-sm font-semibold",
        connected ? "text-emerald-700 dark:text-emerald-300" : "text-muted-foreground")}>
        <Icon aria-hidden size={16} className={cn(!connected && status !== "offline" && "motion-safe:animate-spin")} />
        {labels[status]}{!connected && ball && " · Last known score"}
      </div>
    </section>
  );
}
