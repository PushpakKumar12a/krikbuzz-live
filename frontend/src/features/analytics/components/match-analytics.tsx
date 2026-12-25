"use client";

import { Activity, Award, Flame, Flag, TrendingUp, Zap } from "lucide-react";
import { memo, useMemo, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { Scorecard } from "@/features/scorecard/scorecard";
import { cn } from "@/lib/utils";
import {
  buildOverSeries,
  buildTimeline,
  estimateWinProbability,
  type TimelineKind,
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

function eventIcon(kind: TimelineKind) {
  if (kind === "wicket") return Flame;
  if (kind === "milestone") return Award;
  if (kind === "turning-point") return Zap;
  return Flag;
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

  const series = useMemo(() => buildOverSeries(card), [card]);
  const estimate = useMemo(
    () => estimateWinProbability(card, oversLimit),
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

  return (
    <section
      aria-label="Match analytics"
      className="mt-6 rounded-[18px] border border-border bg-card p-4 sm:p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 text-lg font-extrabold tracking-tight">
          <TrendingUp aria-hidden className="size-5 text-accent" />
          Match analytics
        </h2>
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

      {estimate && (
        <div className="mt-4 rounded-xl border border-border bg-muted/40 p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold">
            <span className="flex items-center gap-1.5 text-foreground">
              <Activity aria-hidden className="size-4 text-accent" />
              {estimate.finished ? "Match outcome" : "Win probability"}
            </span>
            <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-900 dark:bg-amber-950 dark:text-amber-200">
              {estimate.finished ? "Final" : "Estimate only"}
            </span>
          </div>
          <div className="mt-2.5 flex items-baseline justify-between gap-2 text-sm font-extrabold tabular-nums">
            <span className="truncate text-emerald-700 dark:text-highlight">
              {estimate.battingName} {estimate.battingPct}%
            </span>
            <span className="truncate text-right text-sky-700 dark:text-sky-300">
              {estimate.bowlingPct}% {estimate.bowlingName}
            </span>
          </div>
          <div
            role="img"
            aria-label={`${estimate.battingName} ${estimate.battingPct} percent, ${estimate.bowlingName} ${estimate.bowlingPct} percent. ${estimate.method}`}
            className="mt-1.5 flex h-2.5 w-full overflow-hidden rounded-full bg-sky-500/25"
          >
            <div
              className="h-full bg-emerald-600 motion-safe:transition-[width]"
              style={{ width: estimate.battingPct + "%" }}
            />
            <div
              className="h-full bg-sky-600 motion-safe:transition-[width]"
              style={{ width: estimate.bowlingPct + "%" }}
            />
          </div>
          <p className="mt-1.5 text-[11px] text-muted-foreground">
            {estimate.method}
          </p>
        </div>
      )}

      <div className="mt-5 grid gap-6 lg:grid-cols-[minmax(0,1.5fr)_minmax(280px,1fr)]">
        <div className="min-w-0">
          <h3 className="mb-2 text-sm font-bold text-muted-foreground">
            {chart === "manhattan"
              ? "Runs per over (Manhattan)"
              : "Cumulative team score (Worm)"}
          </h3>
          <div
            className="h-[250px] w-full min-w-0 rounded-xl border border-border bg-background/50 p-2"
            data-testid={chart === "manhattan" ? "manhattan-chart" : "worm-chart"}
          >
            {chart === "manhattan" ? (
              <BarChart
                responsive
                style={{ width: "100%", height: "100%" }}
                data={series}
                margin={{ top: 8, right: 12, left: 0, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" opacity={0.25} />
                <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                <YAxis allowDecimals={false} width="auto" tick={{ fontSize: 11 }} />
                <Tooltip
                  contentStyle={{
                    borderRadius: 10,
                    fontSize: 12,
                  }}
                />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar
                  dataKey="first"
                  name={`${firstName} (1st)`}
                  fill="#059669"
                  radius={[4, 4, 0, 0]}
                />
                {secondName && (
                  <Bar
                    dataKey="second"
                    name={`${secondName} (2nd)`}
                    fill="#0284c7"
                    radius={[4, 4, 0, 0]}
                  />
                )}
              </BarChart>
            ) : (
              <LineChart
                responsive
                style={{ width: "100%", height: "100%" }}
                data={series}
                margin={{ top: 8, right: 12, left: 0, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" opacity={0.25} />
                <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                <YAxis allowDecimals={false} width="auto" tick={{ fontSize: 11 }} />
                <Tooltip
                  contentStyle={{
                    borderRadius: 10,
                    fontSize: 12,
                  }}
                />
                <Legend wrapperStyle={{ fontSize: 12 }} />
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
            className="max-h-[250px] space-y-2 overflow-y-auto rounded-xl border border-border bg-background/50 p-3"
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
