"use client";

import { memo, useMemo, useState } from "react";
import { Crest } from "@/features/matches/shared";
import { PlayerAvatar } from "@/features/scorecard/player-avatar";
import type { Innings, Scorecard } from "@/features/scorecard/scorecard";
import { cn } from "@/lib/utils";
import {
  computeBatterBreakdown,
  computeBatterSpatial,
  computeBowlerMatrix,
  computeBowlerPitchMap,
  computeCreaseSummary,
  computePartnerships,
  computeTeamMomentum,
  pitchLengths,
  wagonZones,
  type BatterBreakdown,
  type BatterSpatial,
  type BowlerMatrix,
  type BowlerPitchMap,
  type BreakdownKey,
  type PitchCell,
  type PitchLength,
  type PitchLine,
} from "../utils/live-stats";

const runFilters: Array<{
  key: Exclude<BreakdownKey, "0">;
  label: string;
  stroke: string;
  dot: string;
}> = [
  { key: "1", label: "1s", stroke: "#ffffff", dot: "bg-slate-200 ring-1 ring-slate-400" },
  { key: "2", label: "2s", stroke: "#facc15", dot: "bg-yellow-400" },
  { key: "3", label: "3s", stroke: "#f97316", dot: "bg-orange-500" },
  { key: "4", label: "4s", stroke: "#15803d", dot: "bg-emerald-600" },
  { key: "6", label: "6s", stroke: "#7c3aed", dot: "bg-violet-600" },
];

function polar(cx: number, cy: number, r: number, angleDeg: number) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) };
}

function boundaryDistance(originY: number, centerY: number, fieldRadius: number, angleDeg: number) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  const dy = Math.sin(rad);
  const fy = originY - centerY;
  const b = 2 * fy * dy;
  const c = fy * fy - fieldRadius * fieldRadius;
  return (-b + Math.sqrt(Math.max(0, b * b - 4 * c))) / 2;
}

function wedgePath(cx: number, cy: number, r: number, startAngle: number, endAngle: number) {
  const p1 = polar(cx, cy, r, startAngle);
  const p2 = polar(cx, cy, r, endAngle);
  return `M ${cx} ${cy} L ${p1.x} ${p1.y} A ${r} ${r} 0 0 1 ${p2.x} ${p2.y} Z`;
}

function SpikeField({
  data,
  spatial,
  mode,
  active,
}: {
  data: BatterBreakdown;
  spatial: BatterSpatial;
  mode: "spike" | "wagon";
  active: "all" | Exclude<BreakdownKey, "0">;
}) {
  const filteredSpikes =
    active === "all" ? spatial.spikes : spatial.spikes.filter(s => s.bucket === active);
  const zoneRuns = wagonZones.map((_, idx) =>
    filteredSpikes.filter(s => s.zoneIndex === idx).reduce((sum, s) => sum + s.runs, 0),
  );
  const maxZoneRuns = Math.max(1, ...zoneRuns);
  const displayRuns = filteredSpikes.reduce((sum, s) => sum + s.runs, 0);

  return (
    <div className="flex flex-col items-center">
      <svg
        viewBox="0 0 180 180"
        className="size-44 sm:size-48"
        role="img"
        aria-label={`${data.name} ${mode === "spike" ? "spike graph" : "wagon zone"}: ${displayRuns} runs`}
      >
        <circle cx="90" cy="90" r="82" fill="#9ed07d" fillOpacity="0.9" />
        <ellipse cx="90" cy="90" rx="44" ry="52" fill="#6f945c" fillOpacity="0.48" />

        {mode === "wagon" &&
          wagonZones.map((zone, idx) => {
            const runs = zoneRuns[idx];
            const ratio = runs / maxZoneRuns;
            const start = idx * 45;
            const end = start + 45;
            const labelPos = polar(90, 90, 56, start + 22.5);
            return (
              <g key={zone}>
                <path
                  d={wedgePath(90, 90, 82, start, end)}
                  fill={runs > 0 ? "#006b48" : "#ffffff"}
                  fillOpacity={runs > 0 ? 0.2 + ratio * 0.65 : 0.04}
                  stroke="#ffffff"
                  strokeOpacity="0.55"
                  strokeWidth="1"
                >
                  <title>
                    {zone}: {runs} {runs === 1 ? "run" : "runs"}
                  </title>
                </path>
                {runs > 0 && (
                  <text
                    x={labelPos.x}
                    y={labelPos.y + 4}
                    textAnchor="middle"
                    fontSize="11"
                    fontWeight="800"
                    fill={ratio > 0.45 ? "#ffffff" : "#00372f"}
                  >
                    {runs}
                  </text>
                )}
              </g>
            );
          })}

        <rect x="83" y="64" width="14" height="52" rx="2.5" fill="#e9d295" />
        <circle cx="90" cy="76" r="2.2" fill="#ffffff" stroke="#00372f" strokeWidth="1" />

        {mode === "spike" &&
          spatial.spikes.map(spike => {
            const maxDist = boundaryDistance(76, 90, 80.5, spike.angleDeg);
            const scale =
              spike.bucket === "6"
                ? 1
                : spike.bucket === "4"
                  ? 0.96
                  : Math.min(0.84, spike.radius / 82);
            const tip = polar(90, 76, maxDist * scale, spike.angleDeg);
            const meta = runFilters.find(f => f.key === spike.bucket)!;
            const highlighted = active === "all" || active === spike.bucket;
            return (
              <line
                key={spike.seq}
                x1="90"
                y1="76"
                x2={tip.x}
                y2={tip.y}
                stroke={meta.stroke}
                strokeWidth={spike.bucket === "6" ? 2.8 : spike.bucket === "4" ? 2.4 : 1.9}
                strokeLinecap="round"
                strokeOpacity={highlighted ? 0.96 : 0.14}
              >
                <title>
                  {spike.zone}: {spike.runs} {spike.runs === 1 ? "run" : "runs"}
                </title>
              </line>
            );
          })}
      </svg>
      <p className="mt-1 text-xs font-extrabold tabular-nums">
        {displayRuns} {displayRuns === 1 ? "run" : "runs"}
      </p>
    </div>
  );
}

function BatterPanel({
  data,
  spatial,
  onStrike,
  mode,
}: {
  data: BatterBreakdown;
  spatial: BatterSpatial;
  onStrike: boolean;
  mode: "spike" | "wagon";
}) {
  const [active, setActive] = useState<"all" | Exclude<BreakdownKey, "0">>("all");
  return (
    <div
      className={cn(
        "flex flex-col",
        onStrike && "border-l-4 border-l-primary dark:border-l-highlight",
      )}
    >
      <div className="flex items-center gap-3.5 border-b border-border bg-muted/35 px-4 py-3.5 sm:px-5">
        <PlayerAvatar name={data.name} size={52} className="ring-2 ring-border" />
        <div className="min-w-0">
          <h4 className="truncate text-base font-bold tracking-tight sm:text-[17px]">
            {data.name}
          </h4>
          <p className="mt-0.5 text-xs text-muted-foreground tabular-nums">
            <strong className="font-bold text-foreground">{data.runs} runs</strong> ({data.balls}) ·{" "}
            {data.fours} {data.fours === 1 ? "four" : "fours"} · {data.sixes}{" "}
            {data.sixes === 1 ? "six" : "sixes"}
          </p>
        </div>
      </div>

      <div className="grid flex-1 items-center gap-4 p-4 sm:grid-cols-[minmax(112px,1fr)_auto_auto] sm:p-5">
        <div className="grid grid-cols-2 gap-x-4 gap-y-2.5 sm:block sm:space-y-3">
          <div className="col-span-2 sm:col-span-1">
            <p className="text-[10px] font-bold tracking-wider text-muted-foreground uppercase">
              Productive zone
            </p>
            <p className="mt-0.5 text-sm font-extrabold text-foreground">
              {spatial.productive?.zone ?? "—"}
            </p>
            {spatial.productive && (
              <p className="text-[11px] text-muted-foreground tabular-nums">
                {spatial.productive.runs} runs · {spatial.productive.fours} fours ·{" "}
                {spatial.productive.sixes} six
              </p>
            )}
          </div>
          <div>
            <p className="text-[10px] font-bold tracking-wider text-muted-foreground uppercase">
              Boundary %
            </p>
            <p className="mt-0.5 text-base font-extrabold tabular-nums">{data.boundaryPct}%</p>
            <div className="mt-1 h-1.5 w-24 overflow-hidden rounded-full bg-muted">
              <div
                className="h-full rounded-full bg-primary motion-safe:transition-[width] dark:bg-highlight"
                style={{ width: `${data.boundaryPct}%` }}
              />
            </div>
          </div>
          <div>
            <p className="text-[10px] font-bold tracking-wider text-muted-foreground uppercase">
              Dot ball %
            </p>
            <p className="mt-0.5 text-sm font-bold tabular-nums">{data.dotPct}%</p>
          </div>
        </div>

        <SpikeField data={data} spatial={spatial} mode={mode} active={active} />

        <div
          className="grid grid-cols-3 gap-1.5 sm:grid-cols-1"
          role="group"
          aria-label={`${data.name} run filter`}
        >
          <button
            type="button"
            aria-pressed={active === "all"}
            onClick={() => setActive("all")}
            className={cn(
              "rounded-lg border px-2.5 py-1 text-xs font-bold transition-colors",
              active === "all"
                ? "border-primary bg-primary/10 text-primary dark:border-highlight dark:text-highlight"
                : "border-border bg-card text-muted-foreground hover:text-foreground",
            )}
          >
            All
          </button>
          {runFilters.map(meta => (
            <button
              key={meta.key}
              type="button"
              aria-pressed={active === meta.key}
              onClick={() => setActive(meta.key)}
              className={cn(
                "flex items-center justify-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-bold tabular-nums transition-colors sm:justify-start",
                active === meta.key
                  ? "border-primary bg-primary/10 text-foreground dark:border-highlight"
                  : "border-border bg-card text-muted-foreground hover:text-foreground",
              )}
            >
              <span aria-hidden className={cn("size-2 shrink-0 rounded-full", meta.dot)} />
              <span>
                {meta.label} - {data.counts[meta.key]}
              </span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

function PitchSubGrid({
  label,
  columns,
  grid,
}: {
  label: "RHB" | "LHB";
  columns: PitchLine[];
  grid: Record<PitchLength, Record<PitchLine, PitchCell>>;
}) {
  return (
    <div className="min-w-0">
      <div className="mb-1 grid grid-cols-3 text-center text-[10px] font-bold tracking-wide text-muted-foreground uppercase">
        {columns.map(col => (
          <span key={col}>{col === "middle" ? "M" : col.toUpperCase()}</span>
        ))}
      </div>
      <div className="mb-1 rounded-sm bg-muted px-2 py-0.5 text-center text-[10px] font-extrabold tracking-wide text-foreground uppercase">
        {label}
      </div>
      <div className="grid gap-px rounded-sm bg-border/80 p-px">
        {pitchLengths.map(length => (
          <div key={length} className="grid grid-cols-3 gap-px">
            {columns.map(line => {
              const cell = grid[length][line];
              const bg =
                cell.balls === 0
                  ? undefined
                  : cell.balls === 1
                    ? "#fb923c"
                    : cell.balls === 2
                      ? "#f97316"
                      : "#ea580c";
              return (
                <div
                  key={line}
                  title={`${label} · ${length} · ${line}: ${cell.balls} balls, ${cell.runs} runs, ${cell.wickets} wkt`}
                  className={cn(
                    "grid h-7 min-w-8 place-items-center text-[10px] font-extrabold tabular-nums",
                    cell.balls === 0 ? "bg-card text-transparent" : "text-white",
                  )}
                  style={bg ? { backgroundColor: bg } : undefined}
                >
                  {cell.wickets > 0 ? `${cell.wickets}W` : ""}
                </div>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}

function BowlerPanel({ data, pitch }: { data: BowlerMatrix; pitch: BowlerPitchMap }) {
  return (
    <div className="flex flex-col">
      <div className="flex items-center gap-3.5 border-b border-border bg-muted/35 px-4 py-3.5 sm:px-5">
        <PlayerAvatar name={data.name} size={52} className="ring-2 ring-border" />
        <div className="min-w-0 flex-1">
          <h4 className="truncate text-base font-bold tracking-tight sm:text-[17px]">
            {data.name}
          </h4>
          <dl className="mt-1 flex flex-wrap gap-x-4 gap-y-0.5 tabular-nums">
            {[
              ["O", data.overs],
              ["M", data.maidens],
              ["R", data.runs],
              ["W", data.wickets],
              ["ECO", data.economy],
            ].map(([label, value]) => (
              <div key={String(label)} className="text-left">
                <dt className="text-[10px] font-semibold tracking-wide text-muted-foreground uppercase">
                  {label}
                </dt>
                <dd className="text-sm font-bold text-foreground">{value}</dd>
              </div>
            ))}
          </dl>
        </div>
      </div>

      <div className="overflow-x-auto p-4 sm:p-5">
        <div className="grid min-w-[300px] grid-cols-[minmax(120px,auto)_minmax(96px,1fr)_minmax(96px,1fr)] items-end gap-3">
          <div className="grid gap-px pb-px text-[11px] font-medium text-muted-foreground">
            {pitchLengths.map(length => (
              <span key={length} className="flex h-7 items-center whitespace-nowrap">
                {length}
              </span>
            ))}
          </div>
          <PitchSubGrid label="RHB" columns={["off", "middle", "leg"]} grid={pitch.rhb} />
          <PitchSubGrid label="LHB" columns={["leg", "middle", "off"]} grid={pitch.lhb} />
        </div>
      </div>
    </div>
  );
}

const subTab =
  "rounded-lg border px-3 py-1.5 text-xs font-bold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

export const LiveStats = memo(function LiveStats({
  card,
  side,
}: {
  card: Scorecard;
  side: Innings;
}) {
  const [view, setView] = useState<"all" | "players" | "partnerships">("all");
  const [mode, setMode] = useState<"spike" | "wagon">("spike");
  const crease = useMemo(() => computeCreaseSummary(card, side), [card, side]);
  const batterCards = useMemo(
    () =>
      crease.batters.map(b => ({
        onStrike: b.onStrike,
        breakdown: computeBatterBreakdown(card, side, b.id),
        spatial: computeBatterSpatial(side, b.id),
      })),
    [card, side, crease.batters],
  );
  const bowlerCards = useMemo(
    () =>
      crease.bowlers.map(b => ({
        matrix: computeBowlerMatrix(card, side, b.id),
        pitch: computeBowlerPitchMap(side, b.id),
      })),
    [card, side, crease.bowlers],
  );
  const stands = useMemo(() => computePartnerships(card, side), [card, side]);
  const momentum = useMemo(() => computeTeamMomentum(side, 6), [side]);
  const maxStand = Math.max(1, ...stands.map(s => s.runs));
  const teamName = card.teams.find(t => t.code === side.team)?.name ?? side.team;
  const last = side.deliveries.at(-1);

  if (!last) return null;

  return (
    <section aria-label="Live stats" className="mt-5 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Live stats view">
          {[
            ["all", "All"],
            ["players", "Current Players"],
            ["partnerships", "Partnerships"],
          ].map(([key, label]) => (
            <button
              key={key}
              type="button"
              aria-pressed={view === key}
              onClick={() => setView(key as typeof view)}
              className={cn(
                subTab,
                view === key
                  ? "border-primary bg-primary/10 text-primary dark:border-highlight dark:text-highlight"
                  : "border-border bg-card text-muted-foreground hover:text-foreground",
              )}
            >
              {label}
            </button>
          ))}
        </div>
        <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-bold text-amber-900 dark:bg-amber-950 dark:text-amber-200">
          Simulated spatial layout
        </span>
      </div>

      {(view === "all" || view === "players") && batterCards.length > 0 && (
        <div>
          <h2 className="mb-3 text-xl font-extrabold tracking-tight text-foreground sm:text-[22px]">
            Current Batters
          </h2>
          <div className="overflow-hidden rounded-2xl border border-border bg-card">
            <div
              role="group"
              aria-label="Shot visualization mode"
              className="grid grid-cols-2 border-b border-border bg-card"
            >
              {(
                [
                  ["spike", "Spike Graph"],
                  ["wagon", "Wagon Zone"],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  aria-pressed={mode === key}
                  onClick={() => setMode(key)}
                  className={cn(
                    "py-2.5 text-sm font-bold transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring",
                    mode === key
                      ? "bg-primary text-primary-foreground"
                      : "text-foreground hover:bg-muted/50",
                  )}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="grid grid-cols-1 divide-y divide-border 2xl:grid-cols-2 2xl:divide-x 2xl:divide-y-0">
              {batterCards.map(({ breakdown, spatial, onStrike }) => (
                <BatterPanel
                  key={breakdown.id}
                  data={breakdown}
                  spatial={spatial}
                  onStrike={onStrike}
                  mode={mode}
                />
              ))}
            </div>
          </div>
        </div>
      )}

      {(view === "all" || view === "players") && bowlerCards.length > 0 && (
        <div>
          <h2 className="mb-3 text-xl font-extrabold tracking-tight text-foreground sm:text-[22px]">
            Current Bowlers
          </h2>
          <div className="grid grid-cols-1 divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card 2xl:grid-cols-2 2xl:divide-x 2xl:divide-y-0">
            {bowlerCards.map(({ matrix, pitch }) => (
              <BowlerPanel key={matrix.id} data={matrix} pitch={pitch} />
            ))}
          </div>
        </div>
      )}

      {(view === "all" || view === "partnerships") && stands.length > 0 && (
        <div className="overflow-hidden rounded-2xl border border-border bg-card">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3.5 sm:px-5">
            <h2 className="flex items-center gap-2.5 text-xl font-extrabold tracking-tight text-foreground sm:text-[22px]">
              <Crest name={teamName} className="w-7 shrink-0" />
              <span>{teamName}</span>
            </h2>
            <p className="text-lg font-extrabold tracking-tight tabular-nums sm:text-xl">
              <span className="mr-2 text-sm font-medium text-muted-foreground">
                ({last.score.overs} ov)
              </span>
              {last.score.runs}/{last.score.wickets}
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-muted/35 px-4 py-2 text-xs sm:px-5">
            <span className="font-bold tracking-wide text-muted-foreground uppercase">
              Partnerships
            </span>
            <div className="flex items-center gap-1" aria-label="Recent over momentum">
              <span className="mr-1 hidden text-[11px] font-medium text-muted-foreground sm:inline">
                Last {momentum.length} overs
              </span>
              {momentum.map(item => (
                <span
                  key={item.over}
                  title={`Over ${item.over}: ${item.runs} runs, ${item.wickets} ${item.wickets === 1 ? "wicket" : "wickets"}`}
                  className={cn(
                    "grid size-6 place-items-center rounded text-[11px] font-extrabold text-white tabular-nums",
                    item.kind === "wicket" && "bg-rose-600",
                    item.kind === "big" && "bg-emerald-600",
                    item.kind === "tight" && "bg-slate-500",
                    item.kind === "normal" && "bg-primary",
                  )}
                >
                  {item.kind === "wicket" ? "W" : item.runs}
                </span>
              ))}
            </div>
          </div>

          <div className="divide-y divide-border/60 px-4 py-1 sm:px-5">
            {stands.map(stand => {
              const totalBat = Math.max(1, stand.leftRuns + stand.rightRuns);
              const leftPct = Math.round((stand.leftRuns / totalBat) * 100);
              const barWidth = Math.max(10, Math.round((stand.runs / maxStand) * 100));
              return (
                <div
                  key={stand.key}
                  className="grid grid-cols-[minmax(0,1fr)_minmax(100px,2fr)_minmax(0,1fr)] items-center gap-3 py-3 sm:gap-5"
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <PlayerAvatar name={stand.leftName} size={26} className="hidden sm:inline-flex" />
                    <div className="min-w-0">
                      <p className="truncate text-[13px] font-bold">{stand.leftName}</p>
                      <p className="text-[11px] text-muted-foreground tabular-nums">
                        {stand.leftRuns} ({stand.leftBalls})
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-col items-center gap-1">
                    <span className="text-xs font-bold text-foreground tabular-nums">
                      {stand.runs}
                      {stand.unbroken && "*"} ({stand.balls})
                    </span>
                    <div
                      className="flex h-2 overflow-hidden rounded-full bg-muted"
                      style={{ width: `${barWidth}%` }}
                    >
                      <div
                        className="h-full bg-lime-400 dark:bg-highlight"
                        style={{ width: `${leftPct}%` }}
                      />
                      <div
                        className="h-full bg-emerald-600"
                        style={{ width: `${100 - leftPct}%` }}
                      />
                    </div>
                  </div>

                  <div className="flex min-w-0 items-center justify-end gap-2 text-right">
                    <div className="min-w-0">
                      <p className="truncate text-[13px] font-bold">{stand.rightName}</p>
                      <p className="text-[11px] text-muted-foreground tabular-nums">
                        {stand.rightRuns} ({stand.rightBalls})
                      </p>
                    </div>
                    <PlayerAvatar name={stand.rightName} size={26} className="hidden sm:inline-flex" />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
});
