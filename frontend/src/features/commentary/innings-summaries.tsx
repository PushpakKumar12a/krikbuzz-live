"use client";

import { useQuery } from "@tanstack/react-query";
import { Sparkles } from "lucide-react";
import { z } from "zod";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";

const summaryItem = z.object({
  cycle: z.number().int().positive(),
  innings: z.union([z.literal(1), z.literal(2)]),
  completed_seq: z.number().int().positive(),
  highlights: z.array(z.string()).length(3),
  source: z.enum(["ai", "fallback"]),
  status: z.enum(["pending", "complete", "fallback"]),
  updated_at: z.string(),
});

const summaryList = z.object({
  match_id: z.string(),
  cycle: z.number().int().positive(),
  summaries: z.array(summaryItem),
});

export function InningsSummaries({
  id,
  cycle,
  inningsComplete,
}: {
  id: string;
  cycle: number;
  inningsComplete: boolean;
}) {
  const query = useQuery({
    queryKey: ["summaries", id, cycle, inningsComplete],
    queryFn: ({ signal }) =>
      api(
        "matches/" + encodeURIComponent(id) + "/summaries?cycle=" + cycle,
        summaryList,
        { signal },
      ),
    retry: false,
    refetchInterval: inningsComplete ? 10_000 : false,
    gcTime: 0,
  });

  const summaries = query.data?.summaries ?? [];
  if (!summaries.length) {
    if (!inningsComplete) return null;
    if (query.isError) {
      return (
        <section
          aria-label="Innings summaries"
          role="status"
          className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-[18px] border border-border bg-card px-4 py-3 text-sm text-muted-foreground"
        >
          <span>Innings summary unavailable right now.</span>
          <button
            type="button"
            className="font-bold text-accent underline"
            onClick={() => query.refetch()}
          >
            Retry summary
          </button>
        </section>
      );
    }
    return (
      <section
        aria-label="Innings summaries"
        role="status"
        className="mt-4 flex items-center gap-2 rounded-[18px] border border-border bg-card px-4 py-3 text-sm text-muted-foreground"
      >
        <Sparkles aria-hidden className="size-4 text-accent" />
        Generating 3 grounded innings highlights…
      </section>
    );
  }

  return (
    <section
      aria-label="Innings summaries"
      className="mt-4 grid gap-4 md:grid-cols-2"
    >
      {summaries.map((item) => (
        <article
          key={item.cycle + "-" + item.innings}
          className="rounded-[18px] border border-border bg-card p-4 sm:px-5"
        >
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-base font-extrabold tracking-tight">
              <Sparkles aria-hidden className="size-4 text-accent" />
              {item.innings === 1 ? "1st" : "2nd"} innings highlights
            </h2>
            <span
              className={cn(
                "rounded-full px-2.5 py-0.5 text-xs font-bold",
                item.source === "ai"
                  ? "bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-highlight"
                  : "bg-muted text-muted-foreground",
              )}
            >
              {item.source === "ai" ? "AI summary" : "Fallback summary"}
            </span>
          </div>
          <ol className="space-y-2 text-sm">
            {item.highlights.map((line, index) => (
              <li key={index} className="flex gap-2.5">
                <span
                  aria-hidden
                  className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full bg-muted text-xs font-bold tabular-nums text-muted-foreground"
                >
                  {index + 1}
                </span>
                <span className="wrap-anywhere">{line}</span>
              </li>
            ))}
          </ol>
        </article>
      ))}
    </section>
  );
}
