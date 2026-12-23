import { describe, expect, test } from "bun:test";
import { applyBall, loadStandings, watchMatch } from "@/stores/realtime.slice";
import { makeStore } from "@/stores/store";
import { frame, OrderedFeed, type Ball } from "./balls";
import { retryDelay, socketUrl } from "./websocket-client";

function ball(seq: number): Ball {
  return {
    type: "ball", match_id: "demo", seq, cycle: 1, innings: 1, batting_team: "MBR",
    runs: 1, legal: true, wicket: null,
    over: 1, striker_id: 1, non_striker_id: 2, bowler_id: 22, dismissed_id: null, bat_runs: 1,
    extras: { wides: 0, no_balls: 0, byes: 0, leg_byes: 0 }, free_hit: false,
    over_complete: false, over_runs: 2, innings_complete: false, result: null,
    score: { runs: seq, wickets: 0, overs: "0.2", legal_balls: 2, current_rate: 6, target: null, required_rate: null },
  };
}

describe("match replay", () => {
  test("standings cannot change the delivery cursor or overwrite a newer snapshot", () => {
    const store = makeStore();
    store.dispatch(watchMatch("demo"));
    store.dispatch(applyBall({ ...ball(5), over_complete: true }));
    const board = { match_id: "demo", cycle: 1, through_seq: 5, entries: [] };
    store.dispatch(loadStandings(board));
    store.dispatch(loadStandings({ ...board, through_seq: 3 }));
    store.dispatch(loadStandings({ ...board, match_id: "other", through_seq: 8 }));
    expect(store.getState().realtime.standings).toEqual(board);
    expect(store.getState().realtime.latest?.seq).toBe(5);
    expect(store.getState().realtime.settled).toBe(5);
    store.dispatch(applyBall({ ...ball(6), cycle: 2 }));
    store.dispatch(loadStandings(board));
    expect(store.getState().realtime.standings).toBeNull();
    expect(store.getState().realtime.settled).toBe(0);
  });

  test("a late history response and live duplicates are applied exactly once", () => {
    const applied: number[] = [];
    const feed = new OrderedFeed("demo", 5, event => applied.push(event.seq));
    for (const seq of [5, 6, 9, 8, 9, 10]) feed.receive(ball(seq));
    expect(feed.since).toBe(6);
    expect(feed.hasGap).toBe(true);
    for (const seq of [6, 7, 8, 9, 10, 11]) feed.receive(ball(seq));
    expect(feed.hasGap).toBe(false);
    expect(applied).toEqual([6, 7, 8, 9, 10, 11]);
    expect(feed.since).toBe(11);
  });

  test("a failed update never advances the cursor", () => {
    const feed = new OrderedFeed("demo", 3, () => { throw new Error("failed"); });
    expect(() => feed.receive(ball(4))).toThrow("failed");
    expect(feed.since).toBe(3);
  });

  test("rejects invalid events, other matches and buffer overflow", () => {
    expect(frame.safeParse(ball(0)).success).toBe(false);
    expect(frame.safeParse({ ...ball(1), score: {} }).success).toBe(false);
    const feed = new OrderedFeed("demo", 0, () => {});
    expect(() => feed.receive({ ...ball(1), match_id: "other" })).toThrow("Wrong match");
    for (let seq = 2; seq <= 65; seq++) feed.receive(ball(seq));
    expect(() => feed.receive(ball(66))).toThrow("buffer full");
    expect(feed.since).toBe(0);
  });

  test("Redux retains the last score for the same match across cycles and resets on switch", () => {
    const store = makeStore();
    store.dispatch(watchMatch("demo"));
    store.dispatch(applyBall(ball(45)));
    store.dispatch(applyBall({ ...ball(46), cycle: 2 }));
    store.dispatch(applyBall(ball(45)));
    store.dispatch(applyBall(ball(48)));
    store.dispatch(watchMatch("demo"));
    expect(store.getState().realtime.latest?.seq).toBe(46);
    expect(store.getState().realtime.latest?.cycle).toBe(2);
    store.dispatch(watchMatch("other"));
    store.dispatch(applyBall(ball(47)));
    expect(store.getState().realtime.latest).toBeNull();
  });

  test("uses the native endpoint with bounded retry jitter", () => {
    expect(socketUrl("https://example.org", "demo", 7)).toBe("wss://example.org/ws?matchId=demo&since=7");
    expect(socketUrl("http://localhost:8000", "demo", 0)).toBe("ws://localhost:8000/ws?matchId=demo&since=0");
    for (const [attempt, cap] of [[0, 500], [1, 1000], [12, 30000]]) {
      const delay = retryDelay(attempt);
      expect(delay).toBeGreaterThanOrEqual(cap / 2);
      expect(delay).toBeLessThanOrEqual(cap);
    }
  });
});
