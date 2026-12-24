import { expect, test } from "bun:test";
import { append, maxVisible, message, prepend, type Message, type Page } from "./data";

const event = (seq: number): Message => ({
  type: "chat", version: 1, match_id: "demo", seq, name: "Fan", text: "Four!",
  sent_at: "2026-12-23T12:34:56.123456+00:00",
});

test("chat merges a receipt and its broadcast without duplicates or lost predecessors", () => {
  const page = { messages: [event(10)], next_before: 10 };
  expect(append(page, event(10))).toBe(page);
  expect(append(page, event(12))).toBe(page);
  expect(append(page, { ...event(11), match_id: "another" })).toBe(page);
  const next = append(page, event(11));
  expect(append(next, event(11))).toBe(next);
  expect(append(next, event(12)).messages.map(m => m.seq)).toEqual([10, 11, 12]);
});

test("older pages join at the cursor, and a live room keeps a bounded history", () => {
  const page = { messages: [event(3)], next_before: 3 };
  let current: Page = prepend(page, { messages: [event(1), event(2)], next_before: null });
  expect(current.messages.map(m => m.seq)).toEqual([1, 2, 3]);
  expect(prepend(current, page)).toBe(current);
  for (let seq = 4; seq <= maxVisible + 1; seq++) current = append(current, event(seq));
  expect(current.messages).toHaveLength(maxVisible);
  expect(current.messages[0].seq).toBe(2);
});

test("chat validates version, sequence, and timestamp before rendering", () => {
  expect(message.safeParse(event(1)).success).toBe(true);
  expect(message.safeParse(event(0)).success).toBe(false);
  expect(message.safeParse({ ...event(1), sent_at: "bad" }).success).toBe(false);
  expect(message.safeParse({ ...event(1), version: 2 }).success).toBe(false);
});
