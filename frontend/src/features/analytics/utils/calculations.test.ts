import { expect, test } from "bun:test";
import { buildCard, type Snapshot } from "@/features/scorecard/scorecard";
import type { Ball } from "@/lib/realtime/balls";
import { buildOverSeries, buildTimeline, buildWinProbabilitySeries, estimateWinProbability } from "./calculations";

const teams: Snapshot["teams"] = [
  { code: "MBR", name: "Mumbai Breakers", players: [{ id: 1, name: "Kabir Rao" }, { id: 2, name: "Amar Nair" }] },
  { code: "BLZ", name: "Bengaluru Blaze", players: [{ id: 3, name: "Ishan Varma" }, { id: 4, name: "Neil Menon" }] },
];

function delivery(seq: number, overrides: Partial<Ball> = {}): Ball {
  return {
    type: "ball", match_id: "demo", seq, cycle: 1, innings: 1, over: 1,
    batting_team: "MBR", striker_id: 1, non_striker_id: 2, bowler_id: 3, dismissed_id: null,
    runs: 4, bat_runs: 4, wicket: null, legal: true, over_complete: false, over_runs: 4,
    extras: { wides: 0, no_balls: 0, byes: 0, leg_byes: 0 },
    free_hit: false, innings_complete: false, result: null,
    score: { runs: 4, wickets: 0, overs: "0.1", legal_balls: 1, target: null, current_rate: 24, required_rate: null },
    ...overrides,
  };
}

test("buildOverSeries produces Manhattan and cumulative worm points across both innings", () => {
  const balls: Ball[] = [
    delivery(1, { over: 1, over_runs: 6, runs: 6, bat_runs: 6, score: { runs: 6, wickets: 0, overs: "0.1", legal_balls: 1, target: null, current_rate: 36, required_rate: null } }),
    delivery(2, { over: 1, over_runs: 10, runs: 4, bat_runs: 4, over_complete: true, innings_complete: true, score: { runs: 10, wickets: 0, overs: "1.0", legal_balls: 6, target: null, current_rate: 10, required_rate: null } }),
    delivery(3, { innings: 2, batting_team: "BLZ", striker_id: 3, non_striker_id: 4, bowler_id: 1, over: 1, over_runs: 11, runs: 11, bat_runs: 6, innings_complete: true, result: { winner: "BLZ", by_runs: 0, by_wickets: 10 }, score: { runs: 11, wickets: 0, overs: "0.1", legal_balls: 1, target: 11, current_rate: 66, required_rate: 0 } }),
  ];
  const card = buildCard({ teams, balls }, [], 3);
  const series = buildOverSeries(card);
  expect(series).toHaveLength(1);
  expect(series[0].first).toBe(10);
  expect(series[0].firstTotal).toBe(10);
  expect(series[0].second).toBe(11);
  expect(series[0].secondTotal).toBe(11);
});

test("estimateWinProbability sums to 100 and locks final results", () => {
  const live = buildCard({ teams, balls: [delivery(1)] }, [], 1);
  const est = estimateWinProbability(live, 20)!;
  expect(est.finished).toBe(false);
  expect(est.battingPct + est.bowlingPct).toBe(100);
  expect(est.method.toLowerCase()).toContain("estimate");

  const done = buildCard({
    teams,
    balls: [delivery(1, { innings: 2, batting_team: "BLZ", result: { winner: "BLZ", by_runs: 0, by_wickets: 10 }, score: { runs: 5, wickets: 0, overs: "0.1", legal_balls: 1, target: 5, current_rate: 30, required_rate: 0 } })],
  }, [], 1);
  const finalEst = estimateWinProbability(done, 20)!;
  expect(finalEst.finished).toBe(true);
  expect(finalEst.battingPct).toBe(100);
  expect(finalEst.bowlingPct).toBe(0);
});

test("buildTimeline captures wickets, team milestones, turning points, and results", () => {
  const balls: Ball[] = [
    delivery(1, { runs: 6, bat_runs: 6, over_runs: 16, score: { runs: 52, wickets: 0, overs: "0.5", legal_balls: 5, target: null, current_rate: 62.4, required_rate: null } }),
    delivery(2, { runs: 0, bat_runs: 0, over_runs: 16, wicket: "bowled", dismissed_id: 1, over_complete: true, score: { runs: 52, wickets: 1, overs: "1.0", legal_balls: 6, target: null, current_rate: 52, required_rate: null } }),
  ];
  const card = buildCard({ teams, balls }, [], 2);
  const timeline = buildTimeline(card);
  expect(timeline.some(e => e.kind === "milestone" && e.title.includes("reach 50"))).toBe(true);
  expect(timeline.some(e => e.kind === "wicket" && e.title.includes("Kabir Rao"))).toBe(true);
  expect(timeline.some(e => e.kind === "turning-point" && e.title.includes("Big over"))).toBe(true);
});

test("buildWinProbabilitySeries keeps team orientation fixed across innings", () => {
  const balls: Ball[] = [
    delivery(1, { over: 1, over_runs: 10, runs: 10, bat_runs: 6, over_complete: true, innings_complete: true, score: { runs: 10, wickets: 0, overs: "1.0", legal_balls: 6, target: null, current_rate: 10, required_rate: null } }),
    delivery(2, { innings: 2, batting_team: "BLZ", striker_id: 3, non_striker_id: 4, bowler_id: 1, over: 1, over_runs: 11, runs: 11, bat_runs: 6, innings_complete: true, result: { winner: "BLZ", by_runs: 0, by_wickets: 10 }, score: { runs: 11, wickets: 0, overs: "0.1", legal_balls: 1, target: 11, current_rate: 66, required_rate: 0 } }),
  ];
  const card = buildCard({ teams, balls }, [], 2);
  const wp = buildWinProbabilitySeries(card, 20)!;
  expect(wp.teamACode).toBe("MBR");
  expect(wp.teamBCode).toBe("BLZ");
  expect(wp.points).toHaveLength(2);
  expect(wp.points[0].teamAPct + wp.points[0].teamBPct).toBe(100);
  expect(wp.points[1].teamAPct).toBe(0);
  expect(wp.points[1].teamBPct).toBe(100);
});
