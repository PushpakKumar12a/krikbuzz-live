"use client";

import { ChartNoAxesColumn, Check, SmilePlus } from "lucide-react";
import Link from "next/link";
import { memo } from "react";
import { useMatchLogin } from "@/features/auth/session";
import { cn } from "@/lib/utils";
import { useVotes } from "./use-votes";
import { percentages, type Position } from "./votes";

const reactions = [
  ["fire", "🔥", "Fire"], ["clap", "👏", "Applause"], ["wow", "😮", "Wow"], ["heart", "💚", "Love"],
] as const;
const number = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 });
const control = "relative min-w-0 overflow-hidden rounded-xl border border-border bg-muted/50 text-sm font-bold tabular-nums transition-colors enabled:hover:border-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring aria-pressed:border-accent aria-pressed:bg-emerald-100 aria-pressed:text-emerald-950 dark:aria-pressed:bg-emerald-950 dark:aria-pressed:text-highlight";
type Props = Position & { id: string; home: string; away: string; closed: boolean };

export const FanBar = memo(function FanBar({ id, cycle, innings, over, home, away, closed }: Props) {
  const login = useMatchLogin(id);
  const { counts, team, reaction, message, disabled, send, login: guest, retry } =
    useVotes(id, { cycle, innings, over });
  const shares = percentages(counts?.home ?? 0, counts?.away ?? 0);
  return <section aria-label="Fan votes" className="mt-4 rounded-[18px] border border-border bg-card px-4 py-3.5 sm:px-5">
    <div className="grid items-start gap-4 md:grid-cols-[2fr_3fr] md:gap-6">
      <div>
        <div className="mb-2 flex flex-wrap items-center justify-between gap-1">
          <h2 className="flex items-center gap-2 text-sm font-extrabold">
            <SmilePlus aria-hidden className="size-4 text-accent" />Over {over} reactions
          </h2>
          <span className="text-xs text-muted-foreground">{reaction ? "Sent" : "One per over"}</span>
        </div>
        <div className="grid grid-cols-4 gap-1.5 sm:gap-2">
          {reactions.map(([choice, emoji, label]) =>
            <button key={choice} type="button" disabled={closed || disabled || !!reaction}
              aria-pressed={reaction === choice} aria-label={label + (counts ? ", " + counts[choice] : "")}
              className={cn(control, "flex min-h-11 items-center justify-center gap-1 sm:gap-2")}
              onClick={() => send({ cycle, innings, over, choice })}>
              <span aria-hidden className="text-lg">{emoji}</span>
              <span className="text-xs sm:text-sm">{counts ? number.format(counts[choice]) : "–"}</span>
            </button>)}
        </div>
      </div>
      <div>
        <div className="mb-2 flex flex-wrap items-center justify-between gap-1">
          <h2 className="flex items-center gap-2 text-sm font-extrabold">
            <ChartNoAxesColumn aria-hidden className="size-4 text-accent" />Who are you backing?
          </h2>
          <span className="text-xs text-muted-foreground">
            {counts && (team ? "Voted · " : "") + number.format(shares.total) + (shares.total === 1 ? " vote" : " votes")}
          </span>
        </div>
        <div className="grid grid-cols-2 gap-2">
          {(["home", "away"] as const).map(side =>
            <button type="button" key={side} aria-pressed={team === side} disabled={closed || disabled || !!team}
              onClick={() => send({ cycle, choice: side })}
              className={cn(control, "flex min-h-11 items-center justify-between gap-1 px-2 py-1.5 text-left text-xs sm:px-3 sm:text-sm")}>
              <span aria-hidden className={cn("absolute inset-y-0 left-0 motion-safe:transition-[width]",
                side === "home" ? "bg-emerald-500/15" : "bg-sky-500/15")} style={{ width: shares[side] + "%" }} />
              <span className="relative wrap-anywhere">{side === "home" ? home : away}</span>
              <span className="relative flex shrink-0 items-center gap-1">
                {team === side && <Check aria-hidden className="size-3.5" />}
                {shares.total ? shares[side] + "%" : "–"}
              </span>
            </button>)}
        </div>
      </div>
    </div>
    <div role="status" className="mt-2 flex flex-wrap justify-center gap-2 text-xs text-muted-foreground empty:hidden">
      {closed ? "Voting has ended." : <>
        {message}
        {retry && <button className="font-bold text-accent underline" onClick={() => retry()}>Retry votes</button>}
        {guest && <Link {...login} className="font-bold text-accent underline underline-offset-2">Log in to react and vote</Link>}
      </>}
    </div>
  </section>;
});
