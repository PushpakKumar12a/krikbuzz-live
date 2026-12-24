import { expect, test } from "bun:test";
import { applyBall, loadFanVotes, setFeedStatus, watchMatch } from "@/stores/realtime.slice";
import { makeStore } from "@/stores/store";
import { percentages, tally } from "./votes";

test("poll percentages sum to 100 only after the first vote", () => {
  expect(percentages(0, 0)).toEqual({ total: 0, home: 0, away: 0 });
  expect(percentages(2, 1)).toEqual({ total: 3, home: 67, away: 33 });
});

test("public tallies replace counts without moving the ball cursor", () => {
  const store = makeStore();
  store.dispatch(watchMatch("demo"));
  const snapshot = tally.parse({
    type: "fans", version: 1, match_id: "demo", cycle: 2, innings: 1, over: 4,
    counts: { fire: 1, clap: 0, heart: 0, wow: 0, home: 2, away: 3 },
  });
  store.dispatch(loadFanVotes(snapshot));
  store.dispatch(loadFanVotes(snapshot));
  store.dispatch(loadFanVotes({ ...snapshot, cycle: 1, innings: 2 }));
  store.dispatch(loadFanVotes({ ...snapshot, match_id: "other" }));
  expect(store.getState().realtime.fans).toEqual(snapshot);
  expect(store.getState().realtime.latest).toBeNull();
  expect(tally.safeParse({ ...snapshot, counts: { ...snapshot.counts, home: -1 } }).success).toBe(false);
  store.dispatch(loadFanVotes(null));
  expect(store.getState().realtime.fans).toBeNull();
  store.dispatch(loadFanVotes(snapshot));
  store.dispatch(setFeedStatus("reconnecting"));
  expect(store.getState().realtime.fans).toBeUndefined();
  store.dispatch(loadFanVotes(snapshot));
  store.dispatch(applyBall({
    type: "ball", match_id: "demo", seq: 1, cycle: 3, innings: 1, over: 1, batting_team: "MBR",
    striker_id: 1, non_striker_id: 2, bowler_id: 3, dismissed_id: null,
    runs: 0, bat_runs: 0, wicket: null, legal: true, over_complete: false, over_runs: 0,
    extras: { wides: 0, no_balls: 0, byes: 0, leg_byes: 0 },
    free_hit: false, innings_complete: false, result: null,
    score: { runs: 0, wickets: 0, overs: "0.1", legal_balls: 1, target: null, current_rate: 0, required_rate: null },
  }));
  expect(store.getState().realtime.fans).toBeUndefined();
});
