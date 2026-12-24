import { expect, test } from "bun:test";
import { progress } from "./streaks";

test("pending and void picks leave an exact streak intact", () => {
  const exact = { status: "scored", points: 10 } as const;
  const run = progress([{ status: "pending", points: null }, exact, { status: "void", points: null }, exact, exact]);
  expect([run.current, run.best]).toEqual([3, 3]);
  expect(run.badges.map(b => b.earned)).toEqual([true, true, false]);
});

test("a miss or adjacent pick resets the current run and preserves earned badges", () => {
  for (const miss of [0, 3]) {
    const run = progress([10, miss, 10, 10, 10].map(points => ({ status: "scored", points })));
    expect([run.current, run.best]).toEqual([1, 3]);
    expect(run.badges.every(b => b.earned)).toBe(true);
  }
  expect(progress([]).badges.some(b => b.earned)).toBe(false);
});
