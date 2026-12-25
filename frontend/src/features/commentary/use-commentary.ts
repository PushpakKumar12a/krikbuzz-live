"use client";

import { useQuery } from "@tanstack/react-query";
import { useEffect } from "react";
import { useAppSelector, useAppStore } from "@/stores/hooks";
import { loadCommentary } from "@/stores/realtime.slice";
import { fetchCommentary } from "./data";

export function useCommentary(id: string, firstSeq?: number) {
  const store = useAppStore();
  const commentary = useAppSelector((state) =>
    state.realtime.matchId === id ? state.realtime.commentary : {},
  );
  const since = Math.max(0, (firstSeq ?? 1) - 1);
  const query = useQuery({
    queryKey: ["commentary", id, since],
    enabled: firstSeq !== undefined,
    queryFn: ({ signal }) => fetchCommentary(id, since, signal),
    retry: false,
    staleTime: 30_000,
    gcTime: 0,
  });

  useEffect(() => {
    if (query.data?.commentary.length) {
      store.dispatch(loadCommentary(query.data.commentary));
    }
  }, [query.data, store]);

  return {
    commentary,
    isLoading: query.isLoading,
    isError: query.isError,
    retry: query.refetch,
  };
}
