import { describe, expect, test } from "bun:test";
import { formatHindiCommentary } from "@/features/commentary/hindi";
import type { Scorecard } from "@/features/scorecard/scorecard";
import type { Ball } from "@/lib/realtime/balls";
import { allDeliveries, listBatters, listBowlers, projectWhatIf } from "./extras";

const makeBall = (overrides: Partial<Ball>): Ball => ({
  type: "ball",
  match_id: "demo",
  seq: 1,
  cycle: 1,
  innings: 1,
  batting_team: "MBR",
  runs: 4,
  wicket: null,
  legal: true,
  over: 1,
  striker_id: 1,
  non_striker_id: 2,
  bowler_id: 12,
  dismissed_id: null,
  bat_runs: 4,
  extras: { wides: 0, no_balls: 0, byes: 0, leg_byes: 0 },
  free_hit: false,
  over_complete: false,
  over_runs: 4,
  innings_complete: false,
  result: null,
  score: {
    runs: 4,
    wickets: 0,
    overs: "0.1",
    legal_balls: 1,
    current_rate: 24,
    target: null,
    required_rate: null,
  },
  ...overrides,
});

const card: Scorecard = {
  teams: [
    { code: "MBR", name: "Mumbai Breakers", players: [] },
    { code: "BLZ", name: "Bengaluru Blaze", players: [] },
  ],
  names: { 1: "Kabir Rao", 2: "Amar Nair", 12: "Akash Kumar", 13: "Adil Ali" },
  innings: [
    {
      team: "MBR",
      batting: {
        1: { runs: 14, balls: 6, fours: 2, sixes: 1, dismissal: null, bowler: null },
        2: { runs: 5, balls: 4, fours: 0, sixes: 0, dismissal: "bowled", bowler: 12 },
      },
      bowling: {
        12: { legal: 6, runs: 10, wickets: 1, maidens: 0, wides: 0, noBalls: 0 },
        13: { legal: 4, runs: 9, wickets: 0, maidens: 0, wides: 1, noBalls: 0 },
      },
      extras: { wides: 1, no_balls: 0, byes: 0, leg_byes: 0 },
      chargedThisOver: 0,
      deliveries: [
        makeBall({ seq: 1, bat_runs: 4, runs: 4 }),
        makeBall({
          seq: 2,
          striker_id: 2,
          dismissed_id: 2,
          wicket: "bowled",
          runs: 0,
          bat_runs: 0,
          over_runs: 4,
          score: {
            runs: 4,
            wickets: 1,
            overs: "0.2",
            legal_balls: 2,
            current_rate: 12,
            target: null,
            required_rate: null,
          },
        }),
      ],
    },
  ],
};

describe("phase 5.4 analytics and commentary extras", () => {
  test("formats deterministic Hindi commentary for boundaries and wickets", () => {
    const four = formatHindiCommentary(card.innings[0].deliveries[0], card.names);
    expect(four).toContain("चौका!");
    expect(four).toContain("Kabir Rao");
    expect(four).toContain("4/0");

    const wicket = formatHindiCommentary(card.innings[0].deliveries[1], card.names);
    expect(wicket).toContain("विकेट!");
    expect(wicket).toContain("Amar Nair");
    expect(wicket).toContain("बोल्ड");
  });

  test("lists batters and bowlers sorted by impact and flattens deliveries", () => {
    expect(allDeliveries(card)).toHaveLength(2);
    const batters = listBatters(card);
    expect(batters.map(b => b.name)).toEqual(["Kabir Rao", "Amar Nair"]);
    const bowlers = listBowlers(card);
    expect(bowlers.map(b => b.name)).toEqual(["Akash Kumar", "Adil Ali"]);
  });

  test("projects what-if totals deterministically for first innings and chases", () => {
    const first = projectWhatIf(card, 20, 9);
    expect(first).not.toBeNull();
    expect(first!.finished).toBe(false);
    expect(first!.ballsLeft).toBe(118);
    expect(first!.projectedTotal).toBe(4 + Math.round((9 * 118) / 6));

    const chaseCard: Scorecard = {
      ...card,
      innings: [
        {
          ...card.innings[0],
          deliveries: [
            makeBall({
              seq: 1,
              innings: 2,
              score: {
                runs: 100,
                wickets: 3,
                overs: "10.0",
                legal_balls: 60,
                current_rate: 10,
                target: 180,
                required_rate: 8,
              },
            }),
          ],
        },
      ],
    };
    const chase = projectWhatIf(chaseCard, 20, 10);
    expect(chase!.projectedTotal).toBe(200);
    expect(chase!.outcomeLabel).toContain("+20");
    expect(chase!.projectedWinPct).toBeGreaterThan(50);
  });
});
