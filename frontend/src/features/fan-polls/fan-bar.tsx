"use client";

import { ChartNoAxesColumn, Check } from "lucide-react";
import Link from "next/link";
import { memo } from "react";
import { useMatchLogin } from "@/features/auth/session";
import { Crest } from "@/features/matches/shared";
import { cn } from "@/lib/utils";
import { useVotes } from "./use-votes";
import { percentages, type Position } from "./votes";

const number = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 });
const control = "relative min-w-[140px] flex-1 overflow-hidden rounded-xl border border-border bg-muted/50 text-sm font-bold tabular-nums transition-colors enabled:hover:border-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring aria-pressed:border-accent aria-pressed:bg-emerald-100 aria-pressed:text-emerald-950 dark:aria-pressed:bg-emerald-950 dark:aria-pressed:text-highlight";
type Props = Position & { id: string; home: string; away: string; closed: boolean };

export const FanBar = memo(function FanBar({ id, cycle, innings, over, home, away, closed }: Props) {
  const login = useMatchLogin(id);
  const { counts, team, message, disabled, send, login: guest, retry } =
    useVotes(id, { cycle, innings, over });
  const shares = percentages(counts?.home ?? 0, counts?.away ?? 0);
  return <section aria-label="Fan votes" className="rounded-[18px] border border-border bg-card px-4 py-3.5 sm:px-5">
    <div>
      <div className="mb-2 flex flex-wrap items-center justify-between gap-1">
        <h2 className="flex items-center gap-2 text-sm font-extrabold">
          <ChartNoAxesColumn aria-hidden className="size-4 text-accent" />Who are you backing?
        </h2>
        <span className="text-xs text-muted-foreground">
          {counts && (team ? "Voted · " : "") + number.format(shares.total) + (shares.total === 1 ? " vote" : " votes")}
        </span>
      </div>
      <div className="flex flex-wrap gap-2">
        {(["home", "away"] as const).map(side => {
          const teamName = side === "home" ? home : away;
          return <button type="button" key={side} aria-pressed={team === side} disabled={closed || disabled || !!team}
            onClick={() => send({ cycle, choice: side })}
            className={cn(control, "flex min-h-11 items-center justify-between gap-2 px-3 py-1.5 text-left text-xs sm:text-sm")}>
            <span aria-hidden className={cn("absolute inset-y-0 left-0 motion-safe:transition-[width]",
              side === "home" ? "bg-emerald-500/15" : "bg-sky-500/15")} style={{ width: shares[side] + "%" }} />
            <span className="relative flex min-w-0 items-center gap-2">
              <Crest name={teamName} className="w-5 shrink-0" />
              <span className="truncate">{teamName}</span>
            </span>
            <span className="relative flex shrink-0 items-center gap-1">
              {team === side && <Check aria-hidden className="size-3.5" />}
              {shares.total ? shares[side] + "%" : "–"}
            </span>
          </button>;
        })}
      </div>
    </div>
    <div role="status" className="mt-2 flex flex-wrap justify-center gap-2 text-xs text-muted-foreground empty:hidden">
      {closed ? "Voting has ended." : <>
        {message}
        {retry && <button className="font-bold text-accent underline" onClick={() => retry()}>Retry votes</button>}
        {guest && <Link {...login} className="font-bold text-accent underline underline-offset-2">Log in to vote</Link>}
      </>}
    </div>
  </section>;
});
