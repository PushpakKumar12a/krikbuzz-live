import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { z } from "zod";
import { useAccount } from "@/features/auth/session";
import { api } from "@/lib/api";

const count = z.number().int().nonnegative();
const accuracy = z.number().min(0).max(100);
const totals = { points: count, correct: count, scored: count };

export const standings = z.object({
  match_id: z.string(),
  cycle: count.positive(),
  through_seq: count,
  entries: z.array(z.object({
    rank: count.positive(), name: z.string(), ...totals, accuracy,
  })).max(100),
});
export type Standings = z.infer<typeof standings>;

const history = z.object({
  cycle: count.positive(),
  ...totals,
  accuracy: accuracy.nullable(),
  predictions: z.array(z.object({
    innings: z.union([z.literal(1), z.literal(2)]),
    over: count.positive(),
    bucket: z.enum(["0-5", "6-10", "11+"]),
    status: z.enum(["pending", "void", "scored"]),
    actual_runs: count.nullable(),
    points: count.nullable(),
  })),
});

export interface MatchCycle {
  id: string;
  cycle: number;
  settled: number;
}

export function useStandings({ id, cycle, settled }: MatchCycle, live: Standings | null) {
  const [missed, setMissed] = useState<number | null>(null);
  const stale = !!live && live.through_seq < settled;
  useEffect(() => {
    if (!stale) return;
    // Allow the room's shared update to arrive before falling back to HTTP.
    const timer = window.setTimeout(() => setMissed(settled), 1500);
    return () => window.clearTimeout(timer);
  }, [stale, settled]);
  const query = useQuery({
    queryKey: ["leaderboard", id, cycle, settled],
    enabled: !live || (stale && missed === settled),
    queryFn: ({ signal }) => api(
      "matches/" + encodeURIComponent(id) + "/leaderboard?cycle=" + cycle, standings, { signal },
    ),
    gcTime: 0,
  });
  const data = live && live.through_seq >= (query.data?.through_seq ?? 0) ? live : query.data;
  return { data, retry: query.refetch, error: query.isError };
}

export function useHistory({ id, cycle, settled }: MatchCycle) {
  const { user, token } = useAccount();
  const query = useQuery({
    queryKey: ["my-predictions", user?.id, id, cycle, settled],
    enabled: !!user,
    queryFn: ({ signal }) => api(
      "matches/" + encodeURIComponent(id) + "/predictions/me?cycle=" + cycle,
      history, { token, signal },
    ),
    retry: false,
    gcTime: 0,
  });
  return { ...query, signedIn: !!user };
}
