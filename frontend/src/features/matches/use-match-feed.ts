"use client";

import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { fetchScorecard } from "@/features/scorecard/scorecard";
import { watchFeed } from "@/lib/realtime/websocket-client";
import { useAppSelector, useAppStore } from "@/stores/hooks";
import { loadCard } from "@/stores/realtime.slice";
import type { Match } from "./data";

export const feedLabels = {
  connecting: "Connecting…",
  catchingUp: "Catching up…",
  connected: "Live",
  reconnecting: "Reconnecting…",
  offline: "Offline",
};

export function useMatchFeed(match: Match, leaderboard = false) {
  const store = useAppStore();
  const [initialSeq] = useState(match.last_seq);
  const watcher = useRef<ReturnType<typeof watchFeed> | null>(null);
  const feed = useAppSelector(state => state.realtime.matchId === match.id ? state.realtime : null);
  const cycle = feed?.latest?.cycle;

  useEffect(() => {
    const connection = watchFeed(store, match.id, initialSeq, leaderboard);
    watcher.current = connection;
    return () => {
      connection.stop();
      watcher.current = null;
    };
  }, [store, match.id, initialSeq, leaderboard]);

  useEffect(() => {
    watcher.current?.observe(match.last_seq);
  }, [match.last_seq]);

  const snapshot = useQuery({
    queryKey: ["scorecard", match.id, cycle],
    enabled: !!cycle && !feed?.card,
    queryFn: ({ signal }) => fetchScorecard(match.id, cycle!, signal),
    gcTime: 0,
  });

  useEffect(() => {
    if (snapshot.data) store.dispatch(loadCard(snapshot.data));
  }, [snapshot.data, store]);

  return {
    status: feed?.status ?? "connecting",
    ball: feed?.latest,
    card: feed?.card,
    error: snapshot.isError,
    retry: snapshot.refetch,
  };
}
