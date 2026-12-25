import { describe, expect, test } from "bun:test";
import { formatLastUpdated, validateCachedMatch } from "./scorecard-cache";

const sampleBall = {
  type: "ball" as const,
  match_id: "demo",
  seq: 5,
  cycle: 1,
  innings: 1,
  batting_team: "MBR",
  runs: 4,
  wicket: null,
  legal: true,
  over: 1,
  striker_id: 1,
  non_striker_id: 2,
  bowler_id: 22,
  dismissed_id: null,
  bat_runs: 4,
  extras: { wides: 0, no_balls: 0, byes: 0, leg_byes: 0 },
  free_hit: false,
  over_complete: false,
  over_runs: 6,
  innings_complete: false,
  result: null,
  score: {
    runs: 6,
    wickets: 0,
    overs: "0.5",
    legal_balls: 5,
    current_rate: 7.2,
    target: null,
    required_rate: null,
  },
};

const sampleMatch = {
  id: "demo",
  status: "live" as const,
  home_team: "Mumbai Breakers",
  away_team: "Bengaluru Blaze",
  overs_limit: 20,
  last_seq: 5,
};

describe("scorecard-cache", () => {
  test("accepts valid cached match snapshot with scorecard", () => {
    const parsed = validateCachedMatch({
      matchId: "demo",
      match: sampleMatch,
      ball: sampleBall,
      card: { teams: [], names: { 1: "Kabir Rao" }, innings: [] },
      savedAt: 1_700_000_000_000,
    });
    expect(parsed).not.toBeNull();
    expect(parsed?.ball.seq).toBe(5);
  });

  test("rejects mismatched match IDs or malformed records", () => {
    expect(
      validateCachedMatch({
        matchId: "other",
        match: sampleMatch,
        ball: sampleBall,
        card: null,
        savedAt: 1_700_000_000_000,
      }),
    ).toBeNull();

    expect(
      validateCachedMatch({
        matchId: "demo",
        match: sampleMatch,
        ball: sampleBall,
        card: { teams: "invalid", names: {}, innings: [] },
        savedAt: 1_700_000_000_000,
      }),
    ).toBeNull();

    expect(validateCachedMatch(null)).toBeNull();
  });

  test("formats relative last-updated labels", () => {
    const now = 1_700_000_000_000;
    expect(formatLastUpdated(now - 10_000, now)).toBe("just now");
    expect(formatLastUpdated(now - 180_000, now)).toBe("3m ago");
    expect(formatLastUpdated(now - 7_200_000, now)).toMatch(/\d{1,2}:\d{2}/);
  });
});
