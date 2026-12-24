import { z } from "zod";
import { api, ApiError } from "@/lib/api";

export const message = z.object({
  type: z.literal("chat"),
  version: z.literal(1),
  match_id: z.string(),
  seq: z.number().int().positive(),
  name: z.string().min(1),
  text: z.string().min(1).max(800),
  sent_at: z.iso.datetime({ offset: true }),
});
const history = z.object({
  messages: z.array(message).max(100),
  next_before: z.number().int().positive().nullable(),
});
export type Message = z.infer<typeof message>;
export type Page = z.infer<typeof history>;
export const maxVisible = 300;

function path(id: string) {
  return "matches/" + encodeURIComponent(id) + "/chat";
}

export async function loadPage(id: string, signal?: AbortSignal, before?: number) {
  const page = await api(path(id) + "?limit=30" + (before ? "&before=" + before : ""), history, { signal });
  if (page.messages.some((m, i, list) => m.match_id !== id ||
      (i > 0 && m.seq !== list[i - 1].seq + 1) || (before && m.seq >= before))) {
    throw new Error("Invalid chat history");
  }
  return page;
}

export async function sendMessage(id: string, token: string, text: string) {
  const sent = await api(path(id), message, { token, body: { text } });
  if (sent.match_id !== id) throw new Error("Wrong chat room");
  return sent;
}

// Only append contiguous events. The socket replays any missing predecessor of an HTTP receipt.
export function append(page: Page, event: Message): Page {
  const last = page.messages.at(-1);
  if (last && last.match_id !== event.match_id) return page;
  if (event.seq !== (last?.seq ?? 0) + 1) return page;
  const messages = [...page.messages, event].slice(-maxVisible);
  return { messages, next_before: messages.length === maxVisible ? null : page.next_before };
}

export function prepend(page: Page, older: Page): Page {
  const first = page.messages[0];
  if (!first || older.messages.at(-1)?.seq !== first.seq - 1) return page;
  const messages = [...older.messages, ...page.messages].slice(-maxVisible);
  return { messages, next_before: messages.length === maxVisible ? null : older.next_before };
}

export function chatError(error: unknown) {
  if (error instanceof ApiError) {
    if (error.status === 422) return "Message blocked. Please rephrase it.";
    if (error.status === 503) return "Chat is temporarily unavailable. Try again shortly.";
    if (error.status === 429) return "You’re sending messages too quickly.";
  }
  return "Couldn’t confirm delivery. Check the chat before retrying.";
}
