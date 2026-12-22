import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import type { Ball } from "@/lib/realtime/balls";
import { cn } from "@/lib/utils";
import { outcome, type Innings, type Scorecard } from "./scorecard";

export function BallMark({ ball, dark = false }: { ball: Ball; dark?: boolean }) {
  const label = outcome(ball);
  return <span className={cn(
    "inline-grid size-8 shrink-0 place-items-center rounded-full text-sm font-bold tabular-nums",
    dark ? "bg-white/15 text-white" : "bg-muted text-foreground",
    ball.bat_runs === 4 && "bg-sky-600 text-white",
    ball.bat_runs === 6 && "bg-violet-600 text-white",
    !!ball.wicket && "bg-rose-600 text-white",
    label.length > 1 && "text-[11px]",
  )}>{label}</span>;
}

function description(ball: Ball, names: Scorecard["names"]) {
  const { wides, no_balls, byes, leg_byes } = ball.extras;
  const parts = [];
  if (ball.wicket) parts.push(names[ball.dismissed_id!] + " " + ball.wicket.replace("_", " "));
  if (wides) parts.push(wides === 1 ? "Wide" : wides + " wides");
  if (no_balls) parts.push("No-ball");
  if (byes) parts.push(byes + (byes === 1 ? " bye" : " byes"));
  if (leg_byes) parts.push(leg_byes + (leg_byes === 1 ? " leg bye" : " leg byes"));
  if (ball.bat_runs) parts.push(ball.bat_runs === 6 ? "Six" : ball.bat_runs === 4 ? "Four" :
    ball.bat_runs + (ball.bat_runs === 1 ? " run" : " runs"));
  if (!parts.length) parts.push("Dot ball");
  if (ball.free_hit) parts.push("Free hit");
  return parts.join(" · ");
}

export function Deliveries({ side, card }: { side: Innings; card: Scorecard }) {
  const [count, setCount] = useState(12);
  const events = side.deliveries.slice(-count).reverse();
  return <Card className="gap-0 rounded-2xl border border-border py-0 ring-0">
    <ol aria-label="Ball-by-ball feed" className="divide-y divide-border">
      {events.map(ball => {
        const previous = ball.score.legal_balls - Number(ball.legal);
        return <li key={ball.seq} className="flex items-center gap-3 px-3 py-3.5 sm:px-5">
          <span className="w-7 shrink-0 text-xs font-bold text-muted-foreground tabular-nums">
            {ball.over - 1}.{previous % 6 + 1}
          </span>
          <BallMark ball={ball} />
          <div className="min-w-0 grow">
            <p className="text-[13px] font-semibold">{card.names[ball.bowler_id]} to {card.names[ball.striker_id]}</p>
            <p className="mt-0.5 text-xs text-muted-foreground">{description(ball, card.names)}</p>
          </div>
          <span className="shrink-0 text-xs font-bold tabular-nums">{ball.score.runs}/{ball.score.wickets}</span>
        </li>;
      })}
    </ol>
    {count < side.deliveries.length && <Button variant="ghost" className="h-12 rounded-none border-t border-border text-accent" onClick={() => setCount(n => n + 24)}>
      Show earlier balls
    </Button>}
  </Card>;
}
