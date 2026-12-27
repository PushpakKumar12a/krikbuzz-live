"use client";

import { Activity, Award, Flame, Flag, TrendingUp, Zap } from "lucide-react";
import { memo, useId, useMemo, useState } from "react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { Scorecard } from "@/features/scorecard/scorecard";
import { cn } from "@/lib/utils";
import {
  buildOverSeries,
  buildTimeline,
  buildWinProbabilitySeries,
  estimateWinProbability,
  type TimelineKind,
  type WinProbPoint,
} from "../utils/calculations";
import { MatchExtras } from "./match-extras";

const filters: Array<{ value: "all" | TimelineKind; label: string }> = [
  { value: "all", label: "All" },
  { value: "wicket", label: "Wickets" },
  { value: "milestone", label: "Milestones" },
  { value: "turning-point", label: "Turning points" },
];

const pill =
  "rounded-lg px-3 py-1.5 text-xs font-bold text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring aria-pressed:bg-card aria-pressed:text-foreground aria-pressed:shadow-sm";

const tooltipStyle = {
  backgroundColor: "var(--color-card)",
  borderColor: "var(--color-border)",
  color: "var(--color-foreground)",
  borderRadius: 10,
  fontSize: 12,
};

function eventIcon(kind: TimelineKind) {
  if (kind === "wicket") return Flame;
  if (kind === "milestone") return Award;
  if (kind === "turning-point") return Zap;
  return Flag;
}

function splitOffset(points: WinProbPoint[]) {
  const max = Math.max(...points.map((p) => p.teamAPct));
  const min = Math.min(...points.map((p) => p.teamAPct));
  if (max <= 50) return 0;
  if (min >= 50) return 1;
  return (max - 50) / (max - min);
}

function WinTooltip({
  active,
  payload,
  teamAName,
  teamBName,
}: {
  active?: boolean;
  payload?: Array<{ payload: WinProbPoint }>;
  teamAName: string;
  teamBName: string;
}) {
  if (!active || !payload?.length) return null;
  const point = payload[0].payload;
  return (
    <div className="rounded-xl border border-border bg-card px-3 py-2 text-xs text-foreground shadow-lg">
      <p className="font-bold">
        {point.tooltipLabel} · {point.score}
      </p>
      <p className="mt-1 flex items-center justify-between gap-4 tabular-nums">
        <span className="flex items-center gap-1.5 text-emerald-700 dark:text-highlight">
          <span className="size-2 rounded-full bg-emerald-600" />
          {teamAName}
        </span>
        <strong className="font-extrabold">{point.teamAPct}%</strong>
      </p>
      <p className="mt-0.5 flex items-center justify-between gap-4 tabular-nums">
        <span className="flex items-center gap-1.5 text-sky-700 dark:text-sky-300">
          <span className="size-2 rounded-full bg-sky-600" />
          {teamBName}
        </span>
        <strong className="font-extrabold">{point.teamBPct}%</strong>
      </p>
    </div>
  );
}

export const MatchAnalytics = memo(function MatchAnalytics({
  card,
  oversLimit,
}: {
  card: Scorecard;
  oversLimit: number;
}) {
  const [chart, setChart] = useState<"manhattan" | "worm">("manhattan");
  const [filter, setFilter] = useState<"all" | TimelineKind>("all");
  const gradientId = useId().replace(/:/g, "");

  const series = useMemo(() => buildOverSeries(card), [card]);
  const estimate = useMemo(
    () => estimateWinProbability(card, oversLimit),
    [card, oversLimit],
  );
  const winSeries = useMemo(
    () => buildWinProbabilitySeries(card, oversLimit),
    [card, oversLimit],
  );
  const timeline = useMemo(() => buildTimeline(card), [card]);
  const visible = useMemo(
    () =>
      filter === "all"
        ? timeline
        : timeline.filter(
            (event) =>
              event.kind === filter ||
              (filter === "turning-point" && event.kind === "result"),
          ),
    [timeline, filter],
  );

  if (!series.length) return null;
  const firstCode = card.innings[0]?.team ?? "1st";
  const secondCode = card.innings[1]?.team;
  const firstName =
    card.teams.find((t) => t.code === firstCode)?.name ?? firstCode;
  const secondName = secondCode
    ? (card.teams.find((t) => t.code === secondCode)?.name ?? secondCode)
    : undefined;
  const teamAPct = estimate && winSeries
    ? estimate.battingCode === winSeries.teamACode
      ? estimate.battingPct
      : estimate.bowlingPct
    : 50;
  const teamBPct = 100 - teamAPct;
  const offset = winSeries ? splitOffset(winSeries.points) : 0.5;

  return (
    <section
      aria-label="Match analytics"
      className="mt-6 rounded-[18px] border border-border bg-card p-3 sm:p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <h2 className="flex items-center gap-2 text-lg font-extrabold tracking-tight">
          <TrendingUp aria-hidden className="size-5 text-accent" />
          Match analytics
        </h2>
      </div>

      {estimate && winSeries && (
        <div className="mt-4 rounded-xl border border-border bg-muted/40 p-3 sm:p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold">
            <span className="flex items-center gap-1.5 text-foreground">
              <Activity aria-hidden className="size-4 text-accent" />
              {estimate.finished ? "Match outcome" : "Win probability"}
            </span>
            <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-900 dark:bg-amber-950 dark:text-amber-200">
              {estimate.finished ? "Final" : "Estimate only"}
            </span>
          </div>
          <div className="mt-2.5 grid grid-cols-1 gap-1 text-sm font-extrabold tabular-nums sm:flex sm:items-baseline sm:justify-between sm:gap-3">
            <span className="flex min-w-0 items-center justify-between gap-2 text-emerald-700 sm:justify-start dark:text-highlight">
              <span className="flex min-w-0 items-center gap-1.5">
                <span aria-hidden className="size-2.5 shrink-0 rounded-full bg-emerald-600" />
                <span className="truncate">{winSeries.teamAName}</span>
              </span>
              <span className="shrink-0">{teamAPct}%</span>
            </span>
            <span className="flex min-w-0 items-center justify-between gap-2 text-sky-700 sm:flex-row-reverse sm:justify-start dark:text-sky-300">
              <span className="flex min-w-0 items-center gap-1.5 sm:flex-row-reverse">
                <span aria-hidden className="size-2.5 shrink-0 rounded-full bg-sky-600" />
                <span className="truncate">{winSeries.teamBName}</span>
              </span>
              <span className="shrink-0">{teamBPct}%</span>
            </span>
          </div>
          <div
            data-testid="win-probability-chart"
            role="img"
            aria-label={`${winSeries.teamAName} ${teamAPct} percent, ${winSeries.teamBName} ${teamBPct} percent. ${estimate.method}`}
            className="mt-3 h-[210px] w-full min-w-0 rounded-xl border border-border bg-background/60 p-1.5 sm:h-[240px] sm:p-2 lg:h-[320px] xl:h-[360px]"
          >
            <AreaChart
              responsive
              style={{ width: "100%", height: "100%" }}
              data={winSeries.points}
              margin={{ top: 10, right: 8, left: 0, bottom: 2 }}
            >
              <defs>
                <linearGradient id={`wp-fill-${gradientId}`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset={0} stopColor="#059669" stopOpacity={0.38} />
                  <stop offset={offset} stopColor="#059669" stopOpacity={0.08} />
                  <stop offset={offset} stopColor="#0284c7" stopOpacity={0.08} />
                  <stop offset={1} stopColor="#0284c7" stopOpacity={0.38} />
                </linearGradient>
                <linearGradient id={`wp-stroke-${gradientId}`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset={offset} stopColor="#059669" stopOpacity={1} />
                  <stop offset={offset} stopColor="#0284c7" stopOpacity={1} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" opacity={0.22} />
              <XAxis
                dataKey="label"
                tick={{ fontSize: 10 }}
                minTickGap={34}
                interval="preserveStartEnd"
                padding={{ left: 4, right: 4 }}
              />
              <YAxis
                domain={[0, 100]}
                ticks={[0, 25, 50, 75, 100]}
                tickFormatter={(value) => `${value}%`}
                width={36}
                tick={{ fontSize: 10 }}
              />
              <Tooltip
                content={
                  <WinTooltip
                    teamAName={winSeries.teamAName}
                    teamBName={winSeries.teamBName}
                  />
                }
              />
              <ReferenceLine
                y={50}
                stroke="currentColor"
                strokeDasharray="4 4"
                strokeOpacity={0.45}
                label={{
                  value: "50%",
                  position: "insideTopRight",
                  fontSize: 10,
                  fill: "var(--color-muted-foreground)",
                }}
              />
              <Area
                type="monotone"
                dataKey="teamAPct"
                name={`${winSeries.teamAName} win %`}
                baseValue={50}
                stroke={`url(#wp-stroke-${gradientId})`}
                strokeWidth={2.5}
                fill={`url(#wp-fill-${gradientId})`}
                dot={winSeries.points.length <= 12 ? { r: 3 } : false}
                activeDot={{ r: 5 }}
                isAnimationActive={false}
              />
            </AreaChart>
          </div>
          <p className="mt-2 text-[11px] text-muted-foreground">
            {estimate.method} Above 50% favors {winSeries.teamAName}; below 50% favors{" "}
            {winSeries.teamBName}.
          </p>
        </div>
      )}

      <div className="mt-5 grid gap-6 lg:grid-cols-[minmax(0,1.5fr)_minmax(280px,1fr)]">
        <div className="min-w-0">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-muted-foreground">
              {chart === "manhattan"
                ? "Runs per over (Manhattan)"
                : "Cumulative team score (Worm)"}
            </h3>
            <div
              role="group"
              aria-label="Chart view"
              className="flex rounded-xl bg-muted p-1"
            >
              <button
                type="button"
                className={pill}
                aria-pressed={chart === "manhattan"}
                onClick={() => setChart("manhattan")}
              >
                Manhattan
              </button>
              <button
                type="button"
                className={pill}
                aria-pressed={chart === "worm"}
                onClick={() => setChart("worm")}
              >
                Worm
              </button>
            </div>
          </div>
          {chart === "manhattan" && series.length > 8 && (
            <p className="mb-1.5 text-[11px] font-medium text-muted-foreground sm:hidden">
              Swipe horizontally to see all {series.length} overs →
            </p>
          )}
          <div
            className={cn(
              "w-full min-w-0 rounded-xl border border-border bg-background/50 p-1.5 sm:p-2",
              chart === "manhattan" && "overflow-x-auto overscroll-x-contain",
            )}
            data-testid={chart === "manhattan" ? "manhattan-chart" : "worm-chart"}
          >
            {chart === "manhattan" ? (
              <div
                className="h-[260px] w-full sm:h-[300px] lg:h-[380px] xl:h-[420px]"
                style={{ minWidth: `${Math.max(320, series.length * (secondName ? 34 : 24))}px` }}
              >
                <BarChart
                  responsive
                  style={{ width: "100%", height: "100%" }}
                  data={series}
                  barCategoryGap="22%"
                  barGap={2}
                  margin={{ top: 8, right: 10, left: 0, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" opacity={0.25} />
                  <XAxis
                    dataKey="label"
                    tick={{ fontSize: 10 }}
                    minTickGap={10}
                    interval={0}
                  />
                  <YAxis allowDecimals={false} width={30} tick={{ fontSize: 10 }} />
                  <Tooltip contentStyle={tooltipStyle} />
                  <Legend
                    itemSorter={null}
                    iconSize={10}
                    wrapperStyle={{ fontSize: 11, paddingTop: 6 }}
                  />
                  <Bar
                    dataKey="first"
                    name={`${firstName} (1st)`}
                    fill="#059669"
                    radius={[4, 4, 0, 0]}
                    maxBarSize={24}
                  />
                  {secondName && (
                    <Bar
                      dataKey="second"
                      name={`${secondName} (2nd)`}
                      fill="#0284c7"
                      radius={[4, 4, 0, 0]}
                      maxBarSize={24}
                    />
                  )}
                </BarChart>
              </div>
            ) : (
              <div className="h-[260px] w-full sm:h-[300px] lg:h-[380px] xl:h-[420px]">
                <LineChart
                  responsive
                  style={{ width: "100%", height: "100%" }}
                  data={series}
                  margin={{ top: 8, right: 8, left: 0, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" opacity={0.25} />
                  <XAxis
                    dataKey="label"
                    tick={{ fontSize: 10 }}
                    minTickGap={30}
                    interval="preserveStartEnd"
                  />
                  <YAxis allowDecimals={false} width={34} tick={{ fontSize: 10 }} />
                  <Tooltip contentStyle={tooltipStyle} />
                  <Legend
                    itemSorter={null}
                    iconSize={10}
                    wrapperStyle={{ fontSize: 11, paddingTop: 6 }}
                  />
                  <Line
                    type="monotone"
                    dataKey="firstTotal"
                    name={`${firstName} (1st)`}
                    stroke="#059669"
                    strokeWidth={2.5}
                    dot={{ r: 3 }}
                    connectNulls
                  />
                  {secondName && (
                    <Line
                      type="monotone"
                      dataKey="secondTotal"
                      name={`${secondName} (2nd)`}
                      stroke="#0284c7"
                      strokeWidth={2.5}
                      dot={{ r: 3 }}
                      connectNulls
                    />
                  )}
                </LineChart>
              </div>
            )}
          </div>
        </div>

        <div className="min-w-0">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-muted-foreground">
              Match timeline
            </h3>
            <div
              role="group"
              aria-label="Filter timeline"
              className="flex flex-wrap gap-1 rounded-xl bg-muted p-1"
            >
              {filters.map((item) => (
                <button
                  key={item.value}
                  type="button"
                  aria-pressed={filter === item.value}
                  className={cn(pill, "px-2 py-1 text-[11px]")}
                  onClick={() => setFilter(item.value)}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>
          <ol
            aria-label="Key match moments"
            className="max-h-[260px] space-y-2 overflow-y-auto rounded-xl border border-border bg-background/50 p-3 sm:max-h-[300px] lg:max-h-[380px] xl:max-h-[420px]"
          >
            {visible.length ? (
              visible.map((event) => {
                const Icon = eventIcon(event.kind);
                return (
                  <li
                    key={event.id}
                    className="flex items-start gap-2.5 border-b border-border pb-2 text-xs last:border-b-0 last:pb-0"
                  >
                    <span
                      aria-hidden
                      className={cn(
                        "mt-0.5 grid size-6 shrink-0 place-items-center rounded-full",
                        event.kind === "wicket" &&
                          "bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-200",
                        event.kind === "milestone" &&
                          "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-200",
                        event.kind === "turning-point" &&
                          "bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-200",
                        event.kind === "result" &&
                          "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-highlight",
                      )}
                    >
                      <Icon className="size-3.5" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline justify-between gap-2">
                        <strong className="truncate font-bold text-foreground">
                          {event.title}
                        </strong>
                        <span className="shrink-0 tabular-nums text-muted-foreground">
                          {event.over} · {event.score}
                        </span>
                      </div>
                      <p className="mt-0.5 text-muted-foreground">
                        {event.detail}
                      </p>
                    </div>
                  </li>
                );
              })
            ) : (
              <li className="py-10 text-center text-xs text-muted-foreground">
                No moments in this category yet.
              </li>
            )}
          </ol>
        </div>
      </div>
      <MatchExtras card={card} oversLimit={oversLimit} />
    </section>
  );
});
