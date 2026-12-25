import { z } from "zod";
import { api } from "@/lib/api";

export const commentaryItem = z.object({
  type: z.literal("commentary"),
  version: z.literal(1),
  match_id: z.string(),
  seq: z.number().int().positive(),
  text: z.string().min(1),
  source: z.enum(["ai", "fallback"]),
  status: z.enum(["pending", "complete", "fallback"]),
  updated_at: z.string(),
});

export const commentaryList = z.object({
  commentary: z.array(commentaryItem),
});

export type CommentaryItem = z.infer<typeof commentaryItem>;

export async function fetchCommentary(
  id: string,
  since: number,
  signal?: AbortSignal,
) {
  return api(
    "matches/" + encodeURIComponent(id) + "/commentary?since=" + since + "&limit=100",
    commentaryList,
    { signal },
  );
}

/** Merge commentary updates per ball seq, allowing AI commentary to replace fallback. */
export function mergeCommentary(
  current: Record<number, CommentaryItem>,
  incoming: CommentaryItem[],
) {
  let changed = false;
  const next = { ...current };
  for (const item of incoming) {
    const prev = next[item.seq];
    if (prev && prev.source === "ai" && item.source === "fallback") continue;
    if (prev && prev.source === item.source && prev.status === item.status && prev.text === item.text) {
      continue;
    }
    next[item.seq] = item;
    changed = true;
  }
  if (!changed) return current;
  const keys = Object.keys(next).map(Number).sort((a, b) => a - b);
  if (keys.length > 200) {
    for (const old of keys.slice(0, keys.length - 200)) delete next[old];
  }
  return next;
}
