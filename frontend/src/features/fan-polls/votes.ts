import { z } from "zod";

const positive = z.number().int().positive();
const count = z.number().int().nonnegative();
const position = { cycle: positive, innings: z.union([z.literal(1), z.literal(2)]), over: positive };
export const tally = z.object({
  type: z.literal("fans"), version: z.literal(1), match_id: z.string(),
  ...position,
  counts: z.object({ fire: count, clap: count, wow: count, heart: count, home: count, away: count }),
});
export type Tally = z.infer<typeof tally>;
export const vote = z.union([
  z.object({ ...position, choice: z.enum(["fire", "clap", "wow", "heart"]) }),
  z.object({ cycle: positive, choice: z.enum(["home", "away"]) }),
]);
export type Vote = z.infer<typeof vote>;
export type Position = Pick<Tally, "cycle" | "innings" | "over">;

export function comparePosition(a: Position, b: Position) {
  return a.cycle - b.cycle || a.innings - b.innings || a.over - b.over;
}

export function percentages(home: number, away: number) {
  const total = home + away;
  const share = total ? Math.round(100 * home / total) : 0;
  return { total, home: share, away: total ? 100 - share : 0 };
}
