import { useQuery } from "@tanstack/react-query";
import { z } from "zod";
import { api } from "@/lib/api";

export const matchSchema = z.object({
  id: z.string().min(1),
  status: z.enum(["scheduled", "live", "completed"]),
  home_team: z.string(),
  away_team: z.string(),
  overs_limit: z.number().int().positive(),
  last_seq: z.number().int().nonnegative(),
});

const matches = z.array(matchSchema);

const teams = z.array(z.object({
  code: z.string(),
  name: z.string(),
  players: z.array(z.string()),
}));

export type Match = z.infer<typeof matches>[number];
export const statusLabel = { scheduled: "Upcoming", live: "Live", completed: "Completed" };

export function useMatches() {
  return useQuery({
    queryKey: ["matches"],
    queryFn: ({ signal }) => api("matches", matches, { signal }),
    refetchInterval: 30000,
  });
}

export function useTeams() {
  return useQuery({
    queryKey: ["teams"],
    queryFn: ({ signal }) => api("teams", teams, { signal }),
  });
}

export function matchFormat(match: Match) {
  if (match.overs_limit === 50) return "ODI";
  return match.overs_limit === 20 ? "T20" : match.overs_limit + " overs";
}

export function matchPath(match: Match) {
  return "/matches/" + encodeURIComponent(match.id);
}
