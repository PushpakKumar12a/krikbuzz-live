import { expect, test } from "bun:test";
import { loadCommentary, watchMatch } from "@/stores/realtime.slice";
import { makeStore } from "@/stores/store";
import { mergeCommentary, type CommentaryItem } from "./data";

function item(seq: number, source: "ai" | "fallback", text: string): CommentaryItem {
  return {
    type: "commentary",
    version: 1,
    match_id: "demo",
    seq,
    text,
    source,
    status: source === "ai" ? "complete" : "pending",
    updated_at: "2026-12-24T10:00:00+00:00",
  };
}

test("AI commentary replaces fallback for the same seq and never downgrades", () => {
  const fb = item(5, "fallback", "FOUR! Kabir hits 4.");
  const ai = item(5, "ai", "Kabir crunches Adil for four.");
  let map = mergeCommentary({}, [fb]);
  expect(map[5].source).toBe("fallback");
  map = mergeCommentary(map, [ai]);
  expect(map[5].source).toBe("ai");
  expect(map[5].text).toBe(ai.text);
  const after = mergeCommentary(map, [fb]);
  expect(after).toBe(map);
  expect(after[5].source).toBe("ai");
});

test("Redux stores commentary by match without advancing the ball cursor", () => {
  const store = makeStore();
  store.dispatch(watchMatch("demo"));
  store.dispatch(loadCommentary([item(3, "ai", "Dot ball."), { ...item(4, "ai", "Wrong"), match_id: "other" }]));
  expect(store.getState().realtime.commentary[3]?.text).toBe("Dot ball.");
  expect(store.getState().realtime.commentary[4]).toBeUndefined();
  expect(store.getState().realtime.latest).toBeNull();
  store.dispatch(watchMatch("other"));
  expect(Object.keys(store.getState().realtime.commentary)).toHaveLength(0);
});
