"use client";

import { memo, useMemo } from "react";
import {
  computeCreaseSummary,
  computeRecentOvers,
} from "@/features/analytics/utils/live-stats";
import { Card } from "@/components/ui/card";
import type { Ball } from "@/lib/realtime/balls";
import { cn } from "@/lib/utils";
import { PlayerAvatar } from "./player-avatar";
import { outcome, type Innings, type Scorecard } from "./scorecard";

function BallTile({ ball }: { ball: Ball }) {
  const raw = outcome(ball);
  const label = raw === "0" ? "•" : raw;
  return (
    <span
      title={`Over ${ball.over}: ${raw}`}
      className={cn(
        "grid h-8 min-w-8 shrink-0 place-items-center rounded-lg border px-1 text-xs font-extrabold tabular-nums",
        "border-border bg-card text-foreground",
        raw === "0" && "text-muted-foreground",
        ball.bat_runs === 4 && "border-emerald-600 bg-emerald-600 text-white",
        ball.bat_runs === 6 && "border-violet-600 bg-violet-600 text-white",
        !!ball.wicket && "border-rose-600 bg-rose-600 text-white",
        (ball.extras.wides > 0 || ball.extras.no_balls > 0) &&
          !ball.wicket &&
          ball.bat_runs < 4 &&
          "border-amber-500/70 bg-amber-500/15 text-amber-800 dark:text-amber-200",
      )}
    >
      {label}
    </span>
  );
}

const th =
  "py-2 text-[11px] font-bold tracking-wide text-muted-foreground uppercase";

export const LiveCrease = memo(function LiveCrease({
  card,
  side,
}: {
  card: Scorecard;
  side: Innings;
}) {
  const summary = useMemo(() => computeCreaseSummary(card, side), [card, side]);
  const recentOvers = useMemo(() => computeRecentOvers(side, 8), [side]);
  if (!summary.batters.length && !summary.bowlers.length) return null;

  return (
    <Card
      aria-label="Live crease summary"
      className="mt-4 gap-0 overflow-hidden rounded-[18px] border border-border bg-card py-0 ring-0"
    >
      <div className="overflow-x-auto">
        <table className="w-full min-w-[540px] text-right text-sm tabular-nums">
          <thead className="border-b border-border bg-muted/60">
            <tr>
              <th scope="col" className={cn(th, "pl-4 text-left sm:pl-5")}>
                Batters
              </th>
              <th scope="col" className={cn(th, "px-2")}>R</th>
              <th scope="col" className={cn(th, "px-2")}>B</th>
              <th scope="col" className={cn(th, "px-2")}>4s</th>
              <th scope="col" className={cn(th, "px-2")}>6s</th>
              <th scope="col" className={cn(th, "px-2")}>SR</th>
              <th scope="col" className={cn(th, "pr-4 sm:pr-5")}>Vs bowler</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border/70">
            {summary.batters.map(batter => (
              <tr
                key={batter.id}
                className={cn(
                  batter.onStrike
                    ? "border-l-4 border-l-primary bg-emerald-500/6 dark:border-l-highlight"
                    : "border-l-4 border-l-transparent",
                )}
              >
                <th scope="row" className="py-2.5 pl-3 text-left font-bold sm:pl-4">
                  <span className="flex items-center gap-2.5">
                    <PlayerAvatar name={batter.name} size={30} />
                    <span className="truncate">
                      {batter.name}
                      {batter.onStrike && <span className="sr-only"> On strike</span>}
                    </span>
                  </span>
                </th>
                <td className="px-2 font-extrabold">{batter.runs}</td>
                <td className="px-2 text-muted-foreground">{batter.balls}</td>
                <td className="px-2">{batter.fours}</td>
                <td className="px-2">{batter.sixes}</td>
                <td className="px-2 text-muted-foreground">{batter.strikeRate}</td>
                <td className="pr-4 font-semibold sm:pr-5">
                  {batter.vsBowlerRuns} ({batter.vsBowlerBalls}b)
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="overflow-x-auto border-t border-border">
        <table className="w-full min-w-[540px] text-right text-sm tabular-nums">
          <thead className="border-b border-border bg-muted/60">
            <tr>
              <th scope="col" className={cn(th, "pl-4 text-left sm:pl-5")}>
                Bowlers
              </th>
              <th scope="col" className={cn(th, "px-2")}>O</th>
              <th scope="col" className={cn(th, "px-2")}>M</th>
              <th scope="col" className={cn(th, "px-2")}>R</th>
              <th scope="col" className={cn(th, "px-2")}>W</th>
              <th scope="col" className={cn(th, "px-2")}>Econ</th>
              <th scope="col" className={cn(th, "px-2")}>0s</th>
              <th scope="col" className={cn(th, "px-2")}>4s</th>
              <th scope="col" className={cn(th, "px-2")}>6s</th>
              <th scope="col" className={cn(th, "pr-4 sm:pr-5")}>Spell</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border/70">
            {summary.bowlers.map(bowler => (
              <tr key={bowler.id}>
                <th scope="row" className="py-2.5 pl-4 text-left font-bold sm:pl-5">
                  <span className="flex items-center gap-2.5">
                    <PlayerAvatar name={bowler.name} size={30} />
                    <span className="truncate">{bowler.name}</span>
                  </span>
                </th>
                <td className="px-2">{bowler.overs}</td>
                <td className="px-2 text-muted-foreground">{bowler.maidens}</td>
                <td className="px-2">{bowler.runs}</td>
                <td className="px-2 font-extrabold text-primary dark:text-highlight">
                  {bowler.wickets}
                </td>
                <td className="px-2 text-muted-foreground">{bowler.economy}</td>
                <td className="px-2">{bowler.dots}</td>
                <td className="px-2">{bowler.fours}</td>
                <td className="px-2">{bowler.sixes}</td>
                <td className="pr-4 font-semibold text-muted-foreground sm:pr-5">
                  {bowler.spell}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-border bg-muted/30 px-4 py-2.5 text-xs sm:px-5">
        <span>
          <strong className="text-muted-foreground">Partnership:</strong>{" "}
          <span className="font-bold text-foreground tabular-nums">
            {summary.partnershipRuns} ({summary.partnershipBalls}b · RR {summary.partnershipRate})
          </span>
        </span>
        {summary.lastWicket && (
          <span>
            <strong className="text-muted-foreground">Last wkt:</strong>{" "}
            <span className="font-bold text-foreground">
              {summary.lastWicket.name} {summary.lastWicket.runs} ({summary.lastWicket.balls}b)
            </span>{" "}
            <span className="text-muted-foreground tabular-nums">
              · FOW {summary.lastWicket.score} ({summary.lastWicket.overs})
            </span>
          </span>
        )}
      </div>

      {recentOvers.length > 0 && (
        <div
          aria-label="Recent overs ribbon"
          className="flex items-center gap-3 overflow-x-auto border-t border-border px-4 py-3 sm:px-5"
        >
          {recentOvers.map(item => (
            <div
              key={item.over}
              className="flex shrink-0 items-center gap-2 border-r border-border pr-3 last:border-r-0 last:pr-0"
            >
              <div className="min-w-11 text-right leading-tight">
                <p className="text-[11px] font-bold text-muted-foreground tabular-nums">
                  Ov {item.over}
                </p>
                <p className="text-[10px] font-extrabold text-foreground uppercase tabular-nums">
                  {item.runs} {item.runs === 1 ? "run" : "runs"}
                </p>
              </div>
              <div className="flex items-center gap-1">
                {item.deliveries.map(ball => (
                  <BallTile key={ball.seq} ball={ball} />
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
});
