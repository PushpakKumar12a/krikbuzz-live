"use client";

import { useMutation } from "@tanstack/react-query";
import { MessageSquareQuote, Send, Sparkles } from "lucide-react";
import Link from "next/link";
import { memo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAccount, useMatchLogin } from "@/features/auth/session";
import { ApiError } from "@/lib/api";
import { askError, askMatch, maxQuestionLength, suggestedQuestions } from "./data";

interface QAEntry {
  id: number;
  question: string;
  answer: string;
}

export const AskPanel = memo(function AskPanel({ id }: { id: string }) {
  const { user, token } = useAccount();
  const login = useMatchLogin(id);
  const [draft, setDraft] = useState("");
  const [entries, setEntries] = useState<QAEntry[]>([]);
  const [nextId, setNextId] = useState(1);

  const submit = useMutation({
    mutationFn: async (question: string) => {
      if (!token) throw new ApiError(401);
      const result = await askMatch(id, token, question);
      return { question, answer: result.answer };
    },
    networkMode: "always",
    retry: false,
    gcTime: 0,
    onSuccess: ({ question, answer }) => {
      setEntries((prev) => [{ id: nextId, question, answer }, ...prev].slice(0, 6));
      setNextId((n) => n + 1);
      setDraft("");
    },
  });

  const trimmed = draft.trim();
  const length = [...draft].length;
  const expired = submit.error instanceof ApiError && submit.error.status === 401;
  const canSend = !!trimmed && length <= maxQuestionLength && !submit.isPending;

  function send(question: string) {
    const clean = question.trim();
    if (!clean || !token || submit.isPending) return;
    setDraft(clean);
    submit.mutate(clean);
  }

  return (
    <section
      aria-label="Ask the match"
      className="mt-4 rounded-[18px] border border-border bg-card p-4 sm:px-5"
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-lg font-extrabold tracking-tight">
          <Sparkles aria-hidden className="size-5 text-accent" />
          Ask the match
        </h2>
        <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-bold text-emerald-900 dark:bg-emerald-950 dark:text-highlight">
          Grounded stats only
        </span>
      </div>

      {!user || !token || expired ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-muted/50 px-3.5 py-3 text-sm">
          <p className="text-muted-foreground">
            {expired
              ? "Your session expired. Log in again to keep asking."
              : "Sign in to ask grounded questions about scores, players, overs, and chase targets."}
          </p>
          <Button asChild className="h-9 rounded-xl font-bold">
            <Link {...login}>Log in to ask</Link>
          </Button>
        </div>
      ) : (
        <>
          <div className="mb-3 flex flex-wrap gap-1.5" role="group" aria-label="Sample questions">
            {suggestedQuestions.map((q) => (
              <button
                key={q}
                type="button"
                disabled={submit.isPending}
                onClick={() => send(q)}
                className="rounded-full border border-border bg-muted/50 px-3 py-1 text-xs font-semibold text-foreground transition-colors enabled:hover:border-accent enabled:hover:bg-emerald-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring dark:enabled:hover:bg-emerald-950"
              >
                {q}
              </button>
            ))}
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (canSend) submit.mutate(trimmed);
            }}
          >
            <div className="flex items-center gap-2">
              <Input
                aria-label="Match question"
                aria-describedby="ask-feedback"
                readOnly={submit.isPending}
                autoComplete="off"
                placeholder="e.g. Who is the top scorer?"
                value={draft}
                onChange={(e) => {
                  if (submit.error) submit.reset();
                  setDraft(e.target.value);
                }}
                className="h-10 flex-1 rounded-xl bg-muted/40 px-3"
              />
              <Button
                type="submit"
                disabled={!canSend}
                aria-label="Ask question"
                className="size-10 rounded-xl"
              >
                <Send aria-hidden />
              </Button>
            </div>
            <div
              id="ask-feedback"
              role="status"
              className="mt-1.5 flex items-center justify-between gap-2 text-xs empty:hidden"
            >
              <span className={submit.error ? "text-destructive" : "text-muted-foreground"}>
                {submit.isPending
                  ? "Checking verified match stats…"
                  : submit.error
                    ? askError(submit.error)
                    : null}
              </span>
              {length > 220 && (
                <span className={length > maxQuestionLength ? "text-destructive" : "text-muted-foreground"}>
                  {length}/{maxQuestionLength}
                </span>
              )}
            </div>
          </form>
        </>
      )}

      {entries.length > 0 && (
        <ul aria-label="Answers" className="mt-4 space-y-2.5 border-t border-border pt-3">
          {entries.map((entry) => (
            <li
              key={entry.id}
              className="rounded-xl border border-border bg-muted/30 p-3 text-sm"
            >
              <p className="flex items-start gap-1.5 text-xs font-bold text-muted-foreground">
                <MessageSquareQuote aria-hidden className="mt-0.5 size-3.5 shrink-0 text-accent" />
                <span>{entry.question}</span>
              </p>
              <p className="mt-1 font-medium text-foreground wrap-anywhere">{entry.answer}</p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
});
