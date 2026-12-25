import { z } from "zod";
import { api, ApiError } from "@/lib/api";

export const askResponse = z.object({
  answer: z.string().min(1),
});

export const maxQuestionLength = 300;

export const suggestedQuestions = [
  "Who is the top scorer?",
  "How many wickets have fallen?",
  "What is the run rate?",
  "How many runs are needed?",
] as const;

export async function askMatch(id: string, token: string, question: string) {
  return api(
    "matches/" + encodeURIComponent(id) + "/ask",
    askResponse,
    { token, body: { question } },
  );
}

export function askError(error: unknown) {
  if (error instanceof ApiError) {
    if (error.status === 401) return "Session expired. Log in again to ask a question.";
    if (error.status === 422) return "Please enter a short, valid match question.";
    if (error.status === 404) return "Match not found.";
    if (error.status === 503) return "Match Q&A is temporarily unavailable. Please try again.";
  }
  return "Couldn’t reach Match Q&A. Please try again.";
}
