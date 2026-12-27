"use client";

import {
  ChevronLeft,
  ChevronRight,
  Flame,
  History,
  Minus,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Scale,
  SkipBack,
  SkipForward,
  SlidersHorizontal,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Crest } from "@/features/matches/shared";
import { BallMark } from "@/features/scorecard/deliveries";
import { PlayerAvatar } from "@/features/scorecard/player-avatar";
import { outcome, type Scorecard } from "@/features/scorecard/scorecard";
import { cn } from "@/lib/utils";
import { allDeliveries, listBatters, listBowlers, projectWhatIf } from "../utils/extras";

const tabClass =
  "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring aria-pressed:bg-card aria-pressed:text-foreground aria-pressed:shadow-sm";

function ballHeadline(ball: ReturnType<typeof allDeliveries>[number]) {
  if (ball.wicket) return `WICKET · ${ball.wicket.replace("_", " ")}`;
  if (ball.extras.wides) return `Wide (+${ball.runs})`;
  if (ball.extras.no_balls) return `No-ball (+${ball.runs})`;
  if (ball.bat_runs === 6) return "SIX! Maximum";
  if (ball.bat_runs === 4) return "FOUR! Boundary";
  if (ball.bat_runs === 0 && !ball.extras.byes && !ball.extras.leg_byes) return "Dot ball";
  if (ball.bat_runs === 1) return "1 run";
  return `${ball.runs} ${ball.runs === 1 ? "run" : "runs"}`;
}

function RewindView({ card }: { card: Scorecard }) {
  const deliveries = useMemo(() => allDeliveries(card), [card]);
  const [cursor, setCursor] = useState<number | null>(null);
  const [playing, setPlaying] = useState(false);

  const wicketIndices = useMemo(
    () =>
      deliveries.reduce<number[]>((acc, item, idx) => {
        if (item.wicket) acc.push(idx);
        return acc;
      }, []),
    [deliveries],
  );

  const total = deliveries.length;
  const index = cursor === null ? total - 1 : Math.min(cursor, total - 1);
  const atLatest = total > 0 && (cursor === null || index === total - 1);

  useEffect(() => {
    if (!playing || total === 0) return;
    const timer = window.setInterval(() => {
      setCursor(current => {
        const currentIdx = current === null ? total - 1 : current;
        const next = currentIdx + 1;
        if (next >= total - 1) {
          setPlaying(false);
          return null;
        }
        return next;
      });
    }, 2200);
    return () => window.clearInterval(timer);
  }, [playing, total]);

  if (!total) return null;

  const ball = deliveries[index];
  const teamName = card.teams.find(t => t.code === ball.batting_team)?.name ?? ball.batting_team;
  const progressPct = total <= 1 ? 100 : Math.round((index / (total - 1)) * 100);
  const prevWicket = [...wicketIndices].reverse().find(i => i < index);
  const nextWicket = wicketIndices.find(i => i > index);

  const stripStart = Math.max(0, Math.min(index - 4, Math.max(0, total - 9)));
  const stripEnd = Math.min(total, stripStart + 9);
  const strip = deliveries.slice(stripStart, stripEnd);

  function goTo(next: number) {
    setPlaying(false);
    setCursor(next >= total - 1 ? null : Math.max(0, next));
  }

  function togglePlay() {
    if (playing) {
      setPlaying(false);
      return;
    }
    if (atLatest) setCursor(0);
    setPlaying(true);
  }

  return (
    <div className="space-y-4 rounded-2xl border border-border bg-muted/30 p-3.5 sm:p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-2 text-xs font-bold text-foreground">
          <span
            aria-hidden
            className={cn(
              "size-2 rounded-full",
              atLatest ? "bg-emerald-500 motion-safe:animate-pulse" : "bg-amber-500",
            )}
          />
          {atLatest
            ? `Latest delivery (${total} of ${total})`
            : `Rewind · Ball ${index + 1} of ${total}`}
        </span>
        {!atLatest && (
          <Button
            variant="outline"
            size="sm"
            onClick={() => goTo(total - 1)}
            className="h-8 gap-1.5 rounded-full bg-card px-3 text-xs font-bold"
          >
            <RotateCcw aria-hidden size={13} />
            Back to latest
          </Button>
        )}
      </div>

      {/* Broadcast replay hero card */}
      <div className="relative overflow-hidden rounded-2xl bg-linear-to-br from-[#00372f] via-[#035446] to-[#002620] p-4 text-white shadow-md sm:p-5 dark:from-[#0f2420] dark:via-[#122d26] dark:to-[#0a1412]">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <Crest name={teamName} className="w-8 shrink-0" />
            <div className="min-w-0">
              <p className="truncate text-sm font-extrabold tracking-tight sm:text-base">
                {teamName}
              </p>
              <p className="text-[11px] font-semibold text-emerald-100/80 tabular-nums">
                Innings {ball.innings} · Over {ball.score.overs}
              </p>
            </div>
          </div>
          <div className="text-right tabular-nums">
            <p className="font-sport text-4xl leading-none font-extrabold tracking-tight italic sm:text-[42px]">
              {ball.score.runs}/{ball.score.wickets}
            </p>
            <p className="mt-1 text-[11px] font-bold text-highlight">
              CRR {ball.score.current_rate?.toFixed(2) ?? "—"}
              {ball.score.target != null && ball.score.runs < ball.score.target && (
                <span className="ml-2 text-emerald-100/85">
                  Need {ball.score.target - ball.score.runs}
                </span>
              )}
            </p>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-white/15 pt-3.5">
          <div className="flex min-w-0 items-center gap-3">
            <BallMark ball={ball} dark />
            <div className="min-w-0">
              <p className="text-sm font-extrabold tracking-tight text-white">
                {ballHeadline(ball)}
              </p>
              <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-emerald-50/90">
                <span className="inline-flex items-center gap-1.5 font-semibold">
                  <PlayerAvatar name={card.names[ball.bowler_id] ?? "Bowler"} size={18} />
                  {card.names[ball.bowler_id]}
                </span>
                <span aria-hidden className="text-emerald-200/60">→</span>
                <span className="inline-flex items-center gap-1.5 font-semibold">
                  <PlayerAvatar name={card.names[ball.striker_id] ?? "Batter"} size={18} />
                  {card.names[ball.striker_id]}
                </span>
              </div>
            </div>
          </div>
          {ball.wicket && (
            <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/90 px-2.5 py-1 text-[11px] font-extrabold tracking-wide uppercase">
              <Flame aria-hidden size={12} />
              Wicket
            </span>
          )}
        </div>
      </div>

      {/* Custom scrubber with wicket & boundary ticks */}
      <div className="space-y-3 rounded-xl border border-border bg-card p-3.5">
        <div className="relative flex h-6 items-center">
          <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
            <div
              className="h-full rounded-full bg-primary transition-[width] duration-150 dark:bg-highlight"
              style={{ width: `${progressPct}%` }}
            />
          </div>
          {total > 1 &&
            wicketIndices.map(idx => (
              <span
                key={`w-${idx}`}
                aria-hidden="true"
                className="pointer-events-none absolute top-1/2 h-4 w-1 -translate-x-1/2 -translate-y-1/2 rounded-full bg-rose-500 ring-1 ring-card"
                style={{ left: `${(idx / (total - 1)) * 100}%` }}
              />
            ))}
          <span
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 size-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-card bg-primary shadow-md dark:bg-highlight"
            style={{ left: `${progressPct}%` }}
          />
          <input
            type="range"
            aria-label="Rewind ball"
            min={1}
            max={total}
            value={index + 1}
            onChange={e => goTo(Number(e.target.value) - 1)}
            className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
          />
        </div>

        {/* Transport controls */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <Button
              variant="outline"
              size="icon"
              aria-label="First ball"
              disabled={index <= 0}
              onClick={() => goTo(0)}
              className="size-9 rounded-full"
            >
              <SkipBack aria-hidden size={15} />
            </Button>
            <Button
              variant="outline"
              size="icon"
              aria-label="Previous ball"
              disabled={index <= 0}
              onClick={() => goTo(index - 1)}
              className="size-9 rounded-full"
            >
              <ChevronLeft aria-hidden size={17} />
            </Button>
            <button
              type="button"
              aria-label={playing ? "Pause replay" : "Play replay"}
              onClick={togglePlay}
              className="grid size-10 cursor-pointer place-items-center rounded-full bg-primary text-primary-foreground shadow-sm transition hover:bg-primary/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring active:scale-95"
            >
              {playing ? <Pause aria-hidden size={17} /> : <Play aria-hidden size={17} className="translate-x-px" />}
            </button>
            <Button
              variant="outline"
              size="icon"
              aria-label="Next ball"
              disabled={index >= total - 1}
              onClick={() => goTo(index + 1)}
              className="size-9 rounded-full"
            >
              <ChevronRight aria-hidden size={17} />
            </Button>
            <Button
              variant="outline"
              size="icon"
              aria-label="Latest ball"
              disabled={atLatest}
              onClick={() => goTo(total - 1)}
              className="size-9 rounded-full"
            >
              <SkipForward aria-hidden size={15} />
            </Button>
          </div>

          {wicketIndices.length > 0 && (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={prevWicket === undefined}
                onClick={() => prevWicket !== undefined && goTo(prevWicket)}
                className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-full border border-rose-200 bg-rose-50 px-2.5 text-[11px] font-bold text-rose-700 transition hover:bg-rose-100 disabled:cursor-default disabled:opacity-40 dark:border-rose-900 dark:bg-rose-950/60 dark:text-rose-200"
              >
                <Flame aria-hidden size={12} />
                Prev wkt
              </button>
              <button
                type="button"
                disabled={nextWicket === undefined}
                onClick={() => nextWicket !== undefined && goTo(nextWicket)}
                className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-full border border-rose-200 bg-rose-50 px-2.5 text-[11px] font-bold text-rose-700 transition hover:bg-rose-100 disabled:cursor-default disabled:opacity-40 dark:border-rose-900 dark:bg-rose-950/60 dark:text-rose-200"
              >
                Next wkt
                <Flame aria-hidden size={12} />
              </button>
            </div>
          )}
        </div>

        {/* Clickable nearby ball strip */}
        <div
          className="flex items-center gap-1.5 overflow-x-auto border-t border-border/70 pt-3 [scrollbar-width:none]"
          role="group"
          aria-label="Nearby deliveries"
        >
          {strip.map((item, offset) => {
            const itemIndex = stripStart + offset;
            const active = itemIndex === index;
            const label = outcome(item);
            return (
              <button
                key={item.seq}
                type="button"
                aria-pressed={active}
                aria-label={`Ball ${itemIndex + 1}, over ${item.score.overs}, ${ballHeadline(item)}`}
                onClick={() => goTo(itemIndex)}
                className={cn(
                  "flex min-w-[44px] shrink-0 cursor-pointer flex-col items-center gap-0.5 rounded-xl border px-2 py-1.5 transition",
                  active
                    ? "border-primary bg-primary/10 ring-2 ring-primary/25 dark:border-highlight dark:bg-highlight/10"
                    : "border-border bg-muted/30 hover:bg-muted",
                )}
              >
                <span
                  className={cn(
                    "grid size-6 place-items-center rounded-md text-[11px] font-extrabold tabular-nums",
                    item.wicket
                      ? "bg-rose-600 text-white"
                      : item.bat_runs === 6
                        ? "bg-violet-600 text-white"
                        : item.bat_runs === 4
                          ? "bg-emerald-600 text-white"
                          : "bg-card text-foreground",
                  )}
                >
                  {label === "0" ? "•" : label}
                </span>
                <span className="text-[10px] font-semibold text-muted-foreground tabular-nums">
                  {item.score.overs}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function CompareView({ card }: { card: Scorecard }) {
  const [role, setRole] = useState<"batters" | "bowlers">("batters");
  const batters = useMemo(() => listBatters(card), [card]);
  const bowlers = useMemo(() => listBowlers(card), [card]);
  const [pickA, setPickA] = useState<number>(0);
  const [pickB, setPickB] = useState<number>(1);

  const pool = role === "batters" ? batters : bowlers;
  if (pool.length < 2) {
    return (
      <p className="rounded-xl border border-border bg-background/50 p-4 text-xs text-muted-foreground">
        Need at least two {role} in the scorecard to compare.
      </p>
    );
  }

  const left = pool[pickA] ?? pool[0];
  const right = pool[pickB] ?? pool[1];
  const metrics =
    role === "batters"
      ? (() => {
          const a = batters.find(b => b.id === left.id) ?? batters[0];
          const b = batters.find(p => p.id === right.id) ?? batters[1];
          return [
            ["Runs", a.runs, b.runs],
            ["Balls", a.balls, b.balls],
            ["4s", a.fours, b.fours],
            ["6s", a.sixes, b.sixes],
            ["Strike rate", a.strikeRate, b.strikeRate],
          ];
        })()
      : (() => {
          const a = bowlers.find(b => b.id === left.id) ?? bowlers[0];
          const b = bowlers.find(p => p.id === right.id) ?? bowlers[1];
          return [
            ["Overs", a.overs, b.overs],
            ["Runs", a.runs, b.runs],
            ["Wickets", a.wickets, b.wickets],
            ["Economy", a.economy, b.economy],
            ["Wides / NB", `${a.wides}/${a.noBalls}`, `${b.wides}/${b.noBalls}`],
          ];
        })();

  return (
    <div className="space-y-3 rounded-xl border border-border bg-background/50 p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div role="group" aria-label="Player role" className="flex rounded-lg bg-muted p-0.5">
          <button
            type="button"
            className={tabClass}
            aria-pressed={role === "batters"}
            onClick={() => {
              setRole("batters");
              setPickA(0);
              setPickB(1);
            }}
          >
            Batters
          </button>
          <button
            type="button"
            className={tabClass}
            aria-pressed={role === "bowlers"}
            onClick={() => {
              setRole("bowlers");
              setPickA(0);
              setPickB(1);
            }}
          >
            Bowlers
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <select
          aria-label="First player"
          value={pickA}
          onChange={e => setPickA(Number(e.target.value))}
          className="h-9 rounded-lg border border-input bg-card px-2.5 text-xs font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          {pool.map((p, i) => (
            <option key={p.id} value={i}>
              {p.name} ({p.team})
            </option>
          ))}
        </select>
        <select
          aria-label="Second player"
          value={pickB}
          onChange={e => setPickB(Number(e.target.value))}
          className="h-9 rounded-lg border border-input bg-card px-2.5 text-xs font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          {pool.map((p, i) => (
            <option key={p.id} value={i}>
              {p.name} ({p.team})
            </option>
          ))}
        </select>
      </div>

      <div className="flex items-center justify-between gap-3 rounded-xl border border-border bg-card px-3 py-2.5">
        <span className="flex min-w-0 items-center gap-2 text-xs font-bold">
          <PlayerAvatar name={left.name} size={32} />
          <span className="truncate">{left.name}</span>
        </span>
        <span className="font-sport text-base font-extrabold text-muted-foreground italic">VS</span>
        <span className="flex min-w-0 items-center justify-end gap-2 text-right text-xs font-bold">
          <span className="truncate">{right.name}</span>
          <PlayerAvatar name={right.name} size={32} />
        </span>
      </div>

      <table className="w-full text-xs">
        <tbody className="divide-y divide-border">
          {metrics.map(([label, valA, valB]) => (
            <tr key={String(label)}>
              <td className="py-1.5 text-left font-bold tabular-nums">{valA}</td>
              <th scope="row" className="py-1.5 text-center font-medium text-muted-foreground">
                {label}
              </th>
              <td className="py-1.5 text-right font-bold tabular-nums">{valB}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const whatIfPresets = [
  { label: "Steady", rate: 6 },
  { label: "Par", rate: 8 },
  { label: "Attack", rate: 10 },
  { label: "Death", rate: 12 },
  { label: "Blitz", rate: 15 },
] as const;

function WhatIfView({ card, oversLimit }: { card: Scorecard; oversLimit: number }) {
  const [runRate, setRunRate] = useState(9);
  const projection = useMemo(
    () => projectWhatIf(card, oversLimit, runRate),
    [card, oversLimit, runRate],
  );
  if (!projection) return null;

  const currentScore = projection.projectedTotal - projection.additionalRuns;
  const bowlPct = 100 - projection.projectedWinPct;
  const sliderPct = ((runRate - 4) / (18 - 4)) * 100;
  const oversLeft = `${Math.floor(projection.ballsLeft / 6)}.${projection.ballsLeft % 6}`;

  function setClampedRate(next: number) {
    const rounded = Math.round(Math.min(18, Math.max(4, next)) * 2) / 2;
    setRunRate(rounded);
  }

  return (
    <div className="space-y-4 rounded-2xl border border-border bg-muted/30 p-3.5 sm:p-4">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="inline-flex items-center gap-1.5 font-bold text-foreground">
          <SlidersHorizontal aria-hidden size={14} className="text-accent" />
          {projection.finished ? "Match completed" : "Scenario simulator"}
        </span>
        <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-bold text-amber-900 dark:bg-amber-950 dark:text-amber-200">
          Estimate only
        </span>
      </div>

      {/* Broadcast projection hero card */}
      <div className="rounded-2xl bg-linear-to-br from-[#00372f] via-[#035446] to-[#002620] p-4 text-white shadow-md sm:p-5 dark:from-[#0f2420] dark:via-[#122d26] dark:to-[#0a1412]">
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <Crest name={projection.battingName} className="w-8 shrink-0" />
            <div className="min-w-0">
              <p className="truncate text-sm font-extrabold tracking-tight sm:text-base">
                {projection.battingName}
              </p>
              <p className="text-[11px] font-semibold text-emerald-100/80 tabular-nums">
                {projection.finished
                  ? "Final innings total"
                  : projection.target != null
                    ? `Target ${projection.target} · ${oversLeft} ov left`
                    : `${oversLeft} overs remaining`}
              </p>
            </div>
          </div>

          <div className="shrink-0 text-right tabular-nums">
            <p className="text-[10px] font-bold tracking-wider text-emerald-100/75 uppercase">
              Projected total<span className="sr-only">:</span>
            </p>
            <div className="mt-0.5 flex items-baseline justify-end gap-2">
              {!projection.finished && (
                <span className="rounded-full bg-highlight/20 px-2 py-0.5 text-xs font-extrabold text-highlight">
                  +{projection.additionalRuns}
                </span>
              )}
              <span className="pr-1 font-sport text-4xl leading-none font-extrabold tracking-tight italic sm:text-[44px]">
                {projection.projectedTotal}
              </span>
            </div>
          </div>
        </div>

        <p className="mt-3 text-xs font-semibold text-emerald-50/90 sm:text-[13px]">
          {projection.outcomeLabel}
        </p>

        {/* Split win-probability bar */}
        <div className="mt-4 space-y-1.5 border-t border-white/15 pt-3.5">
          <div className="flex items-baseline justify-between gap-2 text-xs font-extrabold tabular-nums">
            <span className="flex min-w-0 items-center gap-1.5 text-highlight">
              <span aria-hidden className="size-2 shrink-0 rounded-full bg-highlight" />
              <span className="truncate">{projection.battingName}</span>
              <span>{projection.projectedWinPct}%</span>
            </span>
            <span className="flex min-w-0 items-center gap-1.5 text-sky-300">
              <span>{bowlPct}%</span>
              <span className="truncate">{projection.bowlingName}</span>
              <span aria-hidden className="size-2 shrink-0 rounded-full bg-sky-400" />
            </span>
          </div>
          <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-white/10">
            <div
              className="h-full bg-linear-to-r from-emerald-500 to-highlight transition-[width] duration-200"
              style={{ width: `${projection.projectedWinPct}%` }}
            />
            <div
              className="h-full bg-sky-400 transition-[width] duration-200"
              style={{ width: `${bowlPct}%` }}
            />
          </div>
          <p className="text-[10px] text-emerald-100/70">
            Heuristic estimate based on projected margin and wickets in hand.
          </p>
        </div>
      </div>

      {/* Controls & scenario presets */}
      {!projection.finished && (
        <div className="space-y-4 rounded-xl border border-border bg-card p-3.5 sm:p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-[10px] font-bold tracking-wider text-muted-foreground uppercase">
                Assumed run rate
              </p>
              <p className="mt-0.5 flex items-baseline gap-1.5 tabular-nums">
                <span className="text-2xl font-extrabold tracking-tight text-foreground sm:text-3xl">
                  {runRate.toFixed(1)}
                </span>
                <span className="text-xs font-bold text-muted-foreground">runs / over</span>
              </p>
            </div>
            <div className="flex items-center gap-1.5">
              <Button
                variant="outline"
                size="icon"
                aria-label="Decrease run rate"
                disabled={runRate <= 4}
                onClick={() => setClampedRate(runRate - 0.5)}
                className="size-9 rounded-full"
              >
                <Minus aria-hidden size={15} />
              </Button>
              <Button
                variant="outline"
                size="icon"
                aria-label="Increase run rate"
                disabled={runRate >= 18}
                onClick={() => setClampedRate(runRate + 0.5)}
                className="size-9 rounded-full"
              >
                <Plus aria-hidden size={15} />
              </Button>
            </div>
          </div>

          {/* Custom styled range track */}
          <div className="space-y-1.5">
            <div className="relative flex h-6 items-center">
              <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                <div
                  className="h-full rounded-full bg-primary transition-[width] duration-150 dark:bg-highlight"
                  style={{ width: `${sliderPct}%` }}
                />
              </div>
              <span
                aria-hidden="true"
                className="pointer-events-none absolute top-1/2 size-4.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-card bg-primary shadow-md dark:bg-highlight"
                style={{ left: `${sliderPct}%` }}
              />
              <input
                type="range"
                aria-label="Projected run rate"
                min={4}
                max={18}
                step={0.5}
                value={runRate}
                onChange={e => setRunRate(Number(e.target.value))}
                className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
              />
            </div>
            <div className="flex justify-between text-[10px] font-semibold text-muted-foreground tabular-nums">
              {["4.0", "8.0", "12.0", "16.0", "18.0"].map(tick => (
                <span key={tick}>{tick}</span>
              ))}
            </div>
          </div>

          {/* Quick-tap presets */}
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Run rate presets">
            {whatIfPresets.map(preset => {
              const active = runRate === preset.rate;
              return (
                <button
                  key={preset.label}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setRunRate(preset.rate)}
                  className={cn(
                    "cursor-pointer rounded-full border px-3 py-1 text-xs font-bold tabular-nums transition",
                    active
                      ? "border-primary bg-primary/10 text-primary dark:border-highlight dark:text-highlight"
                      : "border-border bg-muted/40 text-muted-foreground hover:bg-muted hover:text-foreground",
                  )}
                >
                  {preset.label} · {preset.rate.toFixed(1)}
                </button>
              );
            })}
          </div>

          {/* Stat tiles */}
          <dl className="grid grid-cols-3 gap-2 border-t border-border/70 pt-3 text-center tabular-nums">
            <div className="rounded-xl bg-muted/50 px-2 py-2">
              <dt className="text-[10px] font-bold tracking-wider text-muted-foreground uppercase">
                Current
              </dt>
              <dd className="mt-0.5 text-sm font-extrabold text-foreground sm:text-base">
                {currentScore}
              </dd>
            </div>
            <div className="rounded-xl bg-muted/50 px-2 py-2">
              <dt className="text-[10px] font-bold tracking-wider text-muted-foreground uppercase">
                Added
              </dt>
              <dd className="mt-0.5 text-sm font-extrabold text-emerald-700 sm:text-base dark:text-highlight">
                +{projection.additionalRuns}
              </dd>
            </div>
            <div className="rounded-xl bg-muted/50 px-2 py-2">
              <dt className="text-[10px] font-bold tracking-wider text-muted-foreground uppercase">
                Balls left
              </dt>
              <dd className="mt-0.5 text-sm font-extrabold text-foreground sm:text-base">
                {projection.ballsLeft}
              </dd>
            </div>
          </dl>
        </div>
      )}
    </div>
  );
}

export function MatchExtras({ card, oversLimit }: { card: Scorecard; oversLimit: number }) {
  const [tab, setTab] = useState<"rewind" | "compare" | "what-if">("rewind");

  return (
    <div className="mt-5 border-t border-border pt-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-bold text-muted-foreground">Explore further</h3>
        <div role="group" aria-label="Match tools" className="flex flex-wrap gap-1 rounded-xl bg-muted p-1">
          <button type="button" className={tabClass} aria-pressed={tab === "rewind"} onClick={() => setTab("rewind")}>
            <History aria-hidden size={14} />
            Rewind
          </button>
          <button type="button" className={tabClass} aria-pressed={tab === "compare"} onClick={() => setTab("compare")}>
            <Scale aria-hidden size={14} />
            Compare
          </button>
          <button type="button" className={tabClass} aria-pressed={tab === "what-if"} onClick={() => setTab("what-if")}>
            <SlidersHorizontal aria-hidden size={14} />
            What-if
          </button>
        </div>
      </div>

      {tab === "rewind" && <RewindView card={card} />}
      {tab === "compare" && <CompareView card={card} />}
      {tab === "what-if" && <WhatIfView card={card} oversLimit={oversLimit} />}
    </div>
  );
}
