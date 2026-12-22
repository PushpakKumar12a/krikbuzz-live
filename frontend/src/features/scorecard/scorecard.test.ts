import { expect, test } from "bun:test";
import type { Ball } from "@/lib/realtime/balls";
import { applyBall, loadCard, watchMatch } from "@/stores/realtime.slice";
import { makeStore } from "@/stores/store";
import { buildCard, matchSummary, outcome, overs, rate } from "./scorecard";

function event(seq: number, changes: Partial<Ball> = {}): Ball {
  return {
    type: "ball", match_id: "demo", cycle: 1, innings: 1, over: 1, seq, batting_team: "MBR",
    bowler_id: 21, striker_id: 1, non_striker_id: 2, legal: true, wicket: null,
    runs: 0, bat_runs: 0, dismissed_id: null, extras: { wides: 0, byes: 0, leg_byes: 0, no_balls: 0 },
    over_complete: false, over_runs: 0, free_hit: false, innings_complete: false, result: null,
    score: { runs: 0, wickets: 0, legal_balls: 0, overs: "0.0", current_rate: null, target: null, required_rate: null },
    ...changes,
  };
}

test("illegal balls, run outs, boundaries and byes are attributed to the correct players", () => {
  const wide = event(1, { legal: false, runs: 2, extras: { ...event(1).extras, wides: 2 } });
  const noBall = event(2, { legal: false, bat_runs: 6, runs: 7, extras: { ...event(1).extras, no_balls: 1 } });
  const balls = [
    wide, noBall,
    event(3, { runs: 1, extras: { ...event(1).extras, leg_byes: 1 } }),
    event(4, { wicket: "run_out", dismissed_id: 2, next_non_striker_id: 3 }),
    event(5, { non_striker_id: 3, runs: 4, bat_runs: 4 }),
    event(6, { non_striker_id: 3, dismissed_id: 1, wicket: "caught" }),
  ];
  const side = buildCard({ teams: [], balls }, [], 6).innings[0];
  expect(side.batting[1]).toEqual({ runs: 10, balls: 5, fours: 1, sixes: 1, dismissal: "caught", bowler: 21 });
  expect(side.batting[2].dismissal).toBe("run_out");
  expect(side.batting[2].bowler).toBeNull();
  expect(side.bowling[21]).toEqual({ legal: 4, runs: 13, wickets: 1, maidens: 0, wides: 2, noBalls: 1 });
  expect(outcome(wide)).toBe("2wd");
  expect(outcome(noBall)).toBe("7nb");
  expect(rate(13, 4)).toBe("19.50");
  expect(rate(0, 0)).toBe("—");
  expect(overs(11)).toBe("1.5");
  expect(overs(12)).toBe("2.0");
});

test("a completed over with only byes is a maiden", () => {
  const balls = Array.from({ length: 6 }, (_, i) => event(i + 1, {
    extras: { ...event(1).extras, byes: i ? 0 : 2 }, runs: i ? 0 : 2, over_complete: i === 5,
  }));
  const side = buildCard({ teams: [], balls }, [], 6).innings[0];
  expect(side.bowling[21].maidens).toBe(1);
  expect(side.extras.byes).toBe(2);
});

test("snapshot races, innings transitions and stale responses cannot double-count deliveries", () => {
  const store = makeStore();
  const state = () => store.getState().realtime;
  store.dispatch(watchMatch("demo"));
  store.dispatch(applyBall(event(2)));
  store.dispatch(applyBall(event(3)));
  const snapshot = { teams: [], balls: [event(1), event(2)] };
  store.dispatch(loadCard(snapshot));
  store.dispatch(loadCard(snapshot));
  store.dispatch(applyBall(event(3)));
  expect(state().card?.innings[0].deliveries.map(b => b.seq)).toEqual([1, 2, 3]);
  const chase = event(4, { innings: 2, batting_team: "BLZ", score: { ...event(1).score, target: 1 } });
  store.dispatch(applyBall(chase));
  expect(state().card?.innings[1].team).toBe("BLZ");
  expect(matchSummary(chase, 20)).toBe("BLZ need 1 run from 120 balls");
  store.dispatch(applyBall(event(5, { cycle: 2 })));
  store.dispatch(loadCard(snapshot));
  expect(state().card).toBeNull();
  store.dispatch(loadCard({ teams: [], balls: [event(5, { cycle: 2 }), event(6, { cycle: 2 })] }));
  expect(state().card?.innings[0].deliveries).toHaveLength(1);
  expect(state().pending).toHaveLength(0);
});
