"use client";

import { ChevronLeft, ChevronRight, History, Scale, SlidersHorizontal } from "lucide-react";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { BallMark } from "@/features/scorecard/deliveries";
import { PlayerAvatar } from "@/features/scorecard/player-avatar";
import type { Scorecard } from "@/features/scorecard/scorecard";
import { allDeliveries, listBatters, listBowlers, projectWhatIf } from "../utils/extras";

const tabClass =
  "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring aria-pressed:bg-card aria-pressed:text-foreground aria-pressed:shadow-sm";

function RewindView({ card }: { card: Scorecard }) {
  const deliveries = useMemo(() => allDeliveries(card), [card]);
  const [cursor, setCursor] = useState<number | null>(null);
  if (!deliveries.length) return null;

  const index = cursor === null ? deliveries.length - 1 : Math.min(cursor, deliveries.length - 1);
  const ball = deliveries[index];
  const atLatest = cursor === null || index === deliveries.length - 1;
  const teamName = card.teams.find(t => t.code === ball.batting_team)?.name ?? ball.batting_team;

  return (
    <div className="space-y-3 rounded-xl border border-border bg-background/50 p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-bold text-foreground">
          {atLatest
            ? `Latest delivery (${deliveries.length} of ${deliveries.length})`
            : `Rewind · Ball ${index + 1} of ${deliveries.length}`}
        </span>
        {!atLatest && (
          <Button variant="outline" size="sm" onClick={() => setCursor(null)}>
            Back to latest
          </Button>
        )}
      </div>

      <div className="flex items-center gap-2">
        <Button
          variant="outline"
          size="icon"
          aria-label="Previous ball"
          disabled={index <= 0}
          onClick={() => setCursor(Math.max(0, index - 1))}
          className="size-8 shrink-0 rounded-lg"
        >
          <ChevronLeft aria-hidden size={16} />
        </Button>
        <input
          type="range"
          aria-label="Rewind ball"
          min={1}
          max={deliveries.length}
          value={index + 1}
          onChange={e => {
            const next = Number(e.target.value) - 1;
            setCursor(next >= deliveries.length - 1 ? null : next);
          }}
          className="h-2 flex-1 cursor-pointer accent-primary"
        />
        <Button
          variant="outline"
          size="icon"
          aria-label="Next ball"
          disabled={index >= deliveries.length - 1}
          onClick={() => {
            const next = index + 1;
            setCursor(next >= deliveries.length - 1 ? null : next);
          }}
          className="size-8 shrink-0 rounded-lg"
        >
          <ChevronRight aria-hidden size={16} />
        </Button>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card p-3 text-sm">
        <div className="flex items-center gap-3">
          <BallMark ball={ball} />
          <div>
            <p className="font-bold">
              {teamName} {ball.score.runs}/{ball.score.wickets}{" "}
              <span className="text-xs font-medium text-muted-foreground">
                ({ball.score.overs} ov · Inn {ball.innings})
              </span>
            </p>
            <p className="text-xs text-muted-foreground">
              {card.names[ball.bowler_id]} to {card.names[ball.striker_id]}
              {ball.wicket ? ` · Wicket (${ball.wicket.replace("_", " ")})` : ""}
            </p>
          </div>
        </div>
        <span className="text-xs font-bold tabular-nums text-muted-foreground">
          CRR {ball.score.current_rate?.toFixed(2) ?? "—"}
        </span>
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

function WhatIfView({ card, oversLimit }: { card: Scorecard; oversLimit: number }) {
  const [runRate, setRunRate] = useState(9);
  const projection = useMemo(
    () => projectWhatIf(card, oversLimit, runRate),
    [card, oversLimit, runRate],
  );
  if (!projection) return null;

  return (
    <div className="space-y-3 rounded-xl border border-border bg-background/50 p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="font-bold text-foreground">
          {projection.finished ? "Match completed" : `Assume ${runRate.toFixed(1)} runs per over`}
        </span>
        <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-900 dark:bg-amber-950 dark:text-amber-200">
          Estimate only
        </span>
      </div>
      {!projection.finished && (
        <input
          type="range"
          aria-label="Projected run rate"
          min={4}
          max={18}
          step={0.5}
          value={runRate}
          onChange={e => setRunRate(Number(e.target.value))}
          className="h-2 w-full cursor-pointer accent-primary"
        />
      )}
      <div className="rounded-xl border border-border bg-card p-3 text-sm">
        <p className="font-extrabold tabular-nums">
          Projected total: {projection.projectedTotal}
          {!projection.finished && (
            <span className="ml-2 text-xs font-medium text-muted-foreground">
              (+{projection.additionalRuns} from {projection.ballsLeft} balls left)
            </span>
          )}
        </p>
        <p className="mt-1 text-xs text-muted-foreground">{projection.outcomeLabel}</p>
        <p className="mt-1.5 text-xs font-semibold text-emerald-700 dark:text-highlight">
          {projection.battingName}: {projection.projectedWinPct}% · {projection.bowlingName}:{" "}
          {100 - projection.projectedWinPct}% (heuristic estimate)
        </p>
      </div>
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
