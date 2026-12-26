import { expect, test } from "bun:test";
import { buildCard, type Snapshot } from "@/features/scorecard/scorecard";
import type { Ball } from "@/lib/realtime/balls";
import {
  computeBatterBreakdown,
  computeBatterSpatial,
  computeBowlerMatrix,
  computeBowlerPitchMap,
  computeCreaseSummary,
  computePartnerships,
  computeRecentOvers,
  computeTeamMomentum,
  pitchLengths,
} from "./live-stats";

const teams: Snapshot["teams"] = [
  {
    code: "MBR",
    name: "Mumbai Breakers",
    players: [
      { id: 1, name: "Kabir Rao" },
      { id: 2, name: "Amar Nair" },
      { id: 3, name: "Dev Patel" },
    ],
  },
  {
    code: "BLZ",
    name: "Bengaluru Blaze",
    players: [
      { id: 4, name: "Ishan Varma" },
      { id: 5, name: "Neil Menon" },
    ],
  },
];

function d(seq: number, over: Partial<Ball>): Ball {
  return {
    type: "ball",
    match_id: "demo",
    seq,
    cycle: 1,
    innings: 1,
    over: 1,
    batting_team: "MBR",
    striker_id: 1,
    non_striker_id: 2,
    next_striker_id: 1,
    next_non_striker_id: 2,
    bowler_id: 4,
    dismissed_id: null,
    runs: 0,
    bat_runs: 0,
    wicket: null,
    legal: true,
    over_complete: false,
    over_runs: 0,
    extras: { wides: 0, no_balls: 0, byes: 0, leg_byes: 0 },
    free_hit: false,
    innings_complete: false,
    result: null,
    score: { runs: 0, wickets: 0, overs: "0.1", legal_balls: 1, target: null, current_rate: 0, required_rate: null },
    ...over,
  };
}

test("computes crease summary, batter breakdown, bowler matrix, and partnerships accurately", () => {
  const balls: Ball[] = [
    d(1, { striker_id: 1, non_striker_id: 2, runs: 4, bat_runs: 4, over_runs: 4, score: { runs: 4, wickets: 0, overs: "0.1", legal_balls: 1, target: null, current_rate: 24, required_rate: null } }),
    d(2, { striker_id: 1, non_striker_id: 2, runs: 1, bat_runs: 1, over_runs: 5, next_striker_id: 2, next_non_striker_id: 1, score: { runs: 5, wickets: 0, overs: "0.2", legal_balls: 2, target: null, current_rate: 15, required_rate: null } }),
    d(3, { striker_id: 2, non_striker_id: 1, wicket: "bowled", dismissed_id: 2, over_runs: 5, next_striker_id: 3, next_non_striker_id: 1, score: { runs: 5, wickets: 1, overs: "0.3", legal_balls: 3, target: null, current_rate: 10, required_rate: null } }),
    d(4, { striker_id: 3, non_striker_id: 1, runs: 6, bat_runs: 6, over_runs: 11, next_striker_id: 3, next_non_striker_id: 1, score: { runs: 11, wickets: 1, overs: "0.4", legal_balls: 4, target: null, current_rate: 16.5, required_rate: null } }),
  ];

  const card = buildCard({ teams, balls }, [], 4);
  const side = card.innings[0];

  const crease = computeCreaseSummary(card, side);
  expect(crease.batters).toHaveLength(2);
  expect(crease.batters[0].id).toBe(3);
  expect(crease.batters[0].runs).toBe(6);
  expect(crease.partnershipRuns).toBe(6);
  expect(crease.partnershipBalls).toBe(1);
  expect(crease.lastWicket?.name).toBe("Amar Nair");

  const breakdown = computeBatterBreakdown(card, side, 1);
  expect(breakdown.runs).toBe(5);
  expect(breakdown.balls).toBe(2);
  expect(breakdown.counts["4"]).toBe(1);
  expect(breakdown.counts["1"]).toBe(1);
  expect(breakdown.boundaryPct).toBe(80);

  const matrix = computeBowlerMatrix(card, side, 4);
  expect(matrix.wickets).toBe(1);
  expect(matrix.cells[0].rows.fours).toBe(1);
  expect(matrix.cells[0].rows.sixes).toBe(1);
  expect(matrix.cells[0].rows.wickets).toBe(1);

  const stands = computePartnerships(card, side);
  expect(stands).toHaveLength(2);
  expect(stands[0].runs).toBe(5);
  expect(stands[0].unbroken).toBe(false);
  expect(stands[1].runs).toBe(6);
  expect(stands[1].unbroken).toBe(true);

  const overs = computeRecentOvers(side, 4);
  expect(overs).toHaveLength(1);
  expect(overs[0].runs).toBe(11);

  const momentum = computeTeamMomentum(side, 4);
  expect(momentum[0].kind).toBe("wicket");

  const spatial = computeBatterSpatial(side, 1);
  expect(spatial.spikes).toHaveLength(2);
  expect(spatial.zones.reduce((sum, z) => sum + z.runs, 0)).toBe(5);
  expect(spatial.productive?.runs).toBeGreaterThan(0);

  const pitch = computeBowlerPitchMap(side, 4);
  const allCells = [
    ...pitchLengths.flatMap(len => Object.values(pitch.rhb[len])),
    ...pitchLengths.flatMap(len => Object.values(pitch.lhb[len])),
  ];
  expect(allCells.reduce((sum, c) => sum + c.balls, 0)).toBe(4);
  expect(allCells.reduce((sum, c) => sum + c.wickets, 0)).toBe(1);
});
