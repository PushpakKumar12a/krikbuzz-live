import { z } from "zod";
import { api } from "@/lib/api";

const count = z.number().int().nonnegative();
const ball = z.object({
  type: z.literal("ball"),
  match_id: z.string().min(1),
  seq: z.number().int().positive(),
  cycle: z.number().int().positive(),
  innings: z.union([z.literal(1), z.literal(2)]),
  batting_team: z.string().min(1),
  runs: count,
  wicket: z.string().nullable(),
  legal: z.boolean(),
  score: z.object({
    runs: count,
    wickets: count.max(10),
    overs: z.string().regex(/^\d+\.[0-5]$/),
    current_rate: z.number().nullable(),
    target: count.nullable(),
  }),
});

export type Ball = z.infer<typeof ball>;
export const frame = z.discriminatedUnion("type", [ball, z.object({ type: z.literal("pong") })]);

export async function historySince(id: string, since: number, signal: AbortSignal) {
  const { balls } = await api(
    "matches/" + encodeURIComponent(id) + "/balls?since=" + since,
    z.object({ balls: z.array(ball) }),
    { signal },
  );
  return balls;
}

// Hold later balls until every preceding delivery has been applied.
export class OrderedFeed {
  private pending = new Map<number, Ball>();

  constructor(
    private readonly id: string,
    private cursor: number,
    private readonly apply: (ball: Ball) => void,
  ) {}

  get since() { return this.cursor; }
  get hasGap() { return this.pending.size > 0; }

  receive(event: Ball) {
    if (event.match_id !== this.id) throw new Error("Wrong match");
    if (event.seq <= this.cursor) return;
    if (event.seq > this.cursor + 1) {
      if (!this.pending.has(event.seq)) this.pending.set(event.seq, event);
      if (this.pending.size > 64) throw new Error("Replay buffer full");
      return;
    }
    let next: Ball | undefined = event;
    while (next) {
      this.apply(next);
      this.cursor = next.seq;
      this.pending.delete(this.cursor);
      next = this.pending.get(this.cursor + 1);
    }
  }
}
