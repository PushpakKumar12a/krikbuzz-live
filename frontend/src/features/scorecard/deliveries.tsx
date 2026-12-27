import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useCommentary } from "@/features/commentary/use-commentary";
import type { Ball } from "@/lib/realtime/balls";
import { cn } from "@/lib/utils";
import { outcome, overs, type Innings, type Scorecard } from "./scorecard";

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

function CommentaryTile({ ball }: { ball: Ball }) {
  const raw = outcome(ball);
  const label = raw === "0" ? "•" : raw;
  const isExtra = ball.extras.wides > 0 || ball.extras.no_balls > 0 || ball.extras.byes > 0 || ball.extras.leg_byes > 0;
  return (
    <span
      aria-hidden="true"
      className={cn(
        "mt-0.5 grid size-7 shrink-0 place-items-center rounded-md border border-border bg-muted/40 text-xs font-extrabold text-foreground tabular-nums",
        ball.bat_runs === 4 && "border-emerald-700 bg-emerald-600 text-white",
        ball.bat_runs === 6 && "border-violet-700 bg-violet-600 text-white",
        !!ball.wicket && "border-rose-700 bg-rose-600 text-white",
        isExtra && !ball.wicket && ball.bat_runs < 4 && "border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-200",
        label.length > 2 && "text-[10px]",
      )}
    >
      {label}
    </span>
  );
}

function outcomeHeader(ball: Ball) {
  const { wides, no_balls, byes, leg_byes } = ball.extras;
  const parts: string[] = [];
  if (ball.wicket) parts.push("Out");
  if (wides) parts.push(wides === 1 ? "Wide" : `${wides} wides`);
  if (no_balls) parts.push("No-ball");
  if (byes) parts.push(`${byes} ${byes === 1 ? "bye" : "byes"}`);
  if (leg_byes) parts.push(`${leg_byes} ${leg_byes === 1 ? "leg bye" : "leg byes"}`);
  if (ball.bat_runs) {
    parts.push(
      ball.bat_runs === 6 ? "Six" : ball.bat_runs === 4 ? "Four" : `${ball.bat_runs} ${ball.bat_runs === 1 ? "run" : "runs"}`,
    );
  }
  if (!parts.length) parts.push("No run");
  return parts.join(", ");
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

interface OverSummary {
  over: number;
  runs: number;
  wickets: number;
  dots: number;
  fours: number;
  sixes: number;
  extrasCount: number;
  team: string;
  teamName: string;
  scoreRuns: number;
  scoreWickets: number;
  crr: string;
  batters: Array<{ name: string; runs: number; balls: number }>;
  bowler: { name: string; figures: string };
  paragraph: string;
}

interface BallContext {
  strikerRuns: number;
  strikerBalls: number;
  bowlerFigures: string;
  paragraph: string;
}

function plural(count: number, singular: string, pluralWord = `${singular}s`) {
  return `${count} ${count === 1 ? singular : pluralWord}`;
}

function buildBallParagraph(
  ball: Ball,
  names: Scorecard["names"],
  teamName: string,
  strikerRuns: number,
  strikerBalls: number,
  bowlerFigures: string,
): string {
  const bowler = names[ball.bowler_id] ?? `Bowler ${ball.bowler_id}`;
  const striker = names[ball.striker_id] ?? `Batter ${ball.striker_id}`;
  const score = `${teamName} ${ball.score.runs}/${ball.score.wickets} (${ball.score.overs} ov)`;
  const { wides, no_balls, byes, leg_byes } = ball.extras;
  const freeHitNote = ball.free_hit ? " This delivery was a free hit." : "";
  const chaseNote =
    ball.score.target != null && ball.score.runs < ball.score.target
      ? ` They need ${ball.score.target - ball.score.runs} more to win.`
      : "";

  if (ball.wicket) {
    const out = names[ball.dismissed_id ?? ball.striker_id] ?? striker;
    const kind = ball.wicket.replace("_", " ");
    return `${bowler} strikes against ${striker} — ${out} is out (${kind})! The score moves to ${score}, and ${bowler} now has figures of ${bowlerFigures}.${freeHitNote}${chaseNote}`;
  }
  if (wides) {
    return `${bowler} strays down the line for ${plural(wides, "wide")}, adding ${plural(ball.runs, "run")} without counting a legal ball. ${score} with ${striker} still on ${strikerRuns} (${strikerBalls}b).${freeHitNote}${chaseNote}`;
  }
  if (no_balls) {
    const batNote = ball.bat_runs ? ` and ${striker} took ${plural(ball.bat_runs, "run")} off the bat` : "";
    return `No-ball called against ${bowler}${batNote}, making it ${plural(ball.runs, "run")} on the delivery. ${score}; ${bowler} stands at ${bowlerFigures}.${chaseNote}`;
  }
  if (byes || leg_byes) {
    const label = byes ? plural(byes, "bye") : plural(leg_byes, "leg bye");
    return `Not off the bat — ${label} taken off ${bowler}'s delivery to ${striker}. ${score} as ${striker} stays on ${strikerRuns} (${strikerBalls}b).${chaseNote}`;
  }
  if (ball.bat_runs === 6) {
    return `Maximum from ${striker}! Six runs off ${bowler} lift the total to ${score}. ${striker} moves to ${strikerRuns} off ${strikerBalls} balls while ${bowler} reads ${bowlerFigures}.${freeHitNote}${chaseNote}`;
  }
  if (ball.bat_runs === 4) {
    return `${striker} finds the boundary off ${bowler} for four runs, pushing the score to ${score}. That takes ${striker} to ${strikerRuns} (${strikerBalls}b) against ${bowler}'s figures of ${bowlerFigures}.${freeHitNote}${chaseNote}`;
  }
  if (ball.bat_runs === 0) {
    const rate = ball.score.current_rate != null ? ` (CRR ${ball.score.current_rate.toFixed(2)})` : "";
    return `No run scored — ${bowler} keeps ${striker} quiet to hold ${score}${rate}. ${striker} remains on ${strikerRuns} off ${strikerBalls} balls with ${bowler} on ${bowlerFigures}.${freeHitNote}${chaseNote}`;
  }
  const taken = ball.bat_runs === 1 ? "a single" : `${ball.bat_runs} runs`;
  return `${striker} picks up ${taken} off ${bowler}, keeping the scoreboard ticking to ${score}. ${striker} moves to ${strikerRuns} (${strikerBalls}b) while ${bowler} has ${bowlerFigures}.${freeHitNote}${chaseNote}`;
}

function buildDeliveryData(
  side: Innings,
  card: Scorecard,
): { summaries: Map<number, OverSummary>; ballContexts: Map<number, BallContext> } {
  const summaries = new Map<number, OverSummary>();
  const ballContexts = new Map<number, BallContext>();
  const teamName = card.teams.find(t => t.code === side.team)?.name ?? side.team;
  const bat = new Map<number, { runs: number; balls: number }>();
  const bowl = new Map<number, { legal: number; runs: number; wickets: number; maidens: number }>();
  let overRuns = 0;
  let overCharged = 0;
  let overWickets = 0;
  let overDots = 0;
  let overFours = 0;
  let overSixes = 0;
  let overExtras = 0;
  const dismissals: string[] = [];

  for (const event of side.deliveries) {
    const batter = bat.get(event.striker_id) ?? { runs: 0, balls: 0 };
    batter.runs += event.bat_runs;
    if (!event.extras.wides) batter.balls++;
    bat.set(event.striker_id, batter);
    if (!bat.has(event.non_striker_id)) bat.set(event.non_striker_id, { runs: 0, balls: 0 });

    const bowler = bowl.get(event.bowler_id) ?? { legal: 0, runs: 0, wickets: 0, maidens: 0 };
    if (event.legal) bowler.legal++;
    if (event.wicket && event.wicket !== "run_out") bowler.wickets++;
    const charged = event.bat_runs + event.extras.wides + event.extras.no_balls;
    bowler.runs += charged;
    bowl.set(event.bowler_id, bowler);

    overRuns += event.runs;
    overCharged += charged;
    if (event.bat_runs === 4) overFours++;
    if (event.bat_runs === 6) overSixes++;
    const extraSum =
      event.extras.wides + event.extras.no_balls + event.extras.byes + event.extras.leg_byes;
    overExtras += extraSum;
    if (event.legal && event.runs === 0 && !event.wicket) overDots++;
    if (event.wicket) {
      overWickets++;
      const outName = card.names[event.dismissed_id ?? event.striker_id] ?? "Batter";
      dismissals.push(`${outName} (${event.wicket.replace("_", " ")})`);
    }

    const bowlerFigures = `${overs(bowler.legal)}-${bowler.maidens}-${bowler.runs}-${bowler.wickets}`;
    ballContexts.set(event.seq, {
      strikerRuns: batter.runs,
      strikerBalls: batter.balls,
      bowlerFigures,
      paragraph: buildBallParagraph(
        event,
        card.names,
        teamName,
        batter.runs,
        batter.balls,
        bowlerFigures,
      ),
    });

    if (event.over_complete) {
      if (!overCharged) bowler.maidens++;
      const finalRuns = Math.max(overRuns, event.over_runs);
      const ids = Array.from(
        new Set(
          [event.next_striker_id ?? event.striker_id, event.next_non_striker_id ?? event.non_striker_id].filter(
            (id): id is number => id != null,
          ),
        ),
      );
      const batters = ids.map(id => {
        const stat = bat.get(id) ?? { runs: 0, balls: 0 };
        return { name: card.names[id] ?? `Batter ${id}`, runs: stat.runs, balls: stat.balls };
      });
      const bowlerName = card.names[event.bowler_id] ?? `Bowler ${event.bowler_id}`;
      const figures = `${overs(bowler.legal)}-${bowler.maidens}-${bowler.runs}-${bowler.wickets}`;
      const crr = event.score.current_rate != null ? event.score.current_rate.toFixed(2) : "0.00";

      const highlights: string[] = [];
      if (overFours) highlights.push(plural(overFours, "four"));
      if (overSixes) highlights.push(plural(overSixes, "six", "sixes"));
      if (overDots) highlights.push(plural(overDots, "dot ball"));
      if (overExtras) highlights.push(plural(overExtras, "extra run"));

      const pace =
        finalRuns === 0
          ? `A maiden over from ${bowlerName} keeps ${teamName} pinned at ${event.score.runs}/${event.score.wickets}.`
          : finalRuns >= 14
            ? `A big over worth ${plural(finalRuns, "run")} pushes ${teamName} to ${event.score.runs}/${event.score.wickets} (CRR ${crr}).`
            : finalRuns <= 4
              ? `A tight over yields just ${plural(finalRuns, "run")}, holding ${teamName} to ${event.score.runs}/${event.score.wickets} (CRR ${crr}).`
              : `Over ${event.over} brings ${plural(finalRuns, "run")} as ${teamName} reach ${event.score.runs}/${event.score.wickets} (CRR ${crr}).`;

      const detailParts: string[] = [];
      if (highlights.length) {
        detailParts.push(`${bowlerName}'s over included ${highlights.join(", ")}.`);
      }
      if (dismissals.length) {
        detailParts.push(`Wicket fell: ${dismissals.join(" and ")}.`);
      }
      if (batters.length) {
        const atCrease = batters.map(b => `${b.name} ${b.runs} (${b.balls}b)`).join(" and ");
        detailParts.push(`End-of-over batters: ${atCrease}, with ${bowlerName} at ${figures}.`);
      }
      if (event.score.target != null && event.score.runs < event.score.target) {
        detailParts.push(
          `${teamName} now need ${event.score.target - event.score.runs} more runs from here (target ${event.score.target}).`,
        );
      }

      summaries.set(event.over, {
        over: event.over,
        runs: finalRuns,
        wickets: overWickets,
        dots: overDots,
        fours: overFours,
        sixes: overSixes,
        extrasCount: overExtras,
        team: side.team,
        teamName,
        scoreRuns: event.score.runs,
        scoreWickets: event.score.wickets,
        crr,
        batters,
        bowler: { name: bowlerName, figures },
        paragraph: [pace, ...detailParts].join(" "),
      });
      overRuns = 0;
      overCharged = 0;
      overWickets = 0;
      overDots = 0;
      overFours = 0;
      overSixes = 0;
      overExtras = 0;
      dismissals.length = 0;
    }
  }
  return { summaries, ballContexts };
}

function OverBanner({ summary, first }: { summary: OverSummary; first: boolean }) {
  const runsLabel = plural(summary.runs, "run");
  const wktLabel = summary.wickets > 0 ? ` · ${plural(summary.wickets, "wicket")}` : "";
  return (
    <div
      className={cn(
        "border-b border-emerald-200/80 bg-card dark:border-emerald-900/60",
        !first && "border-t",
      )}
    >
      <div className="flex items-center justify-between gap-3 bg-emerald-50/90 px-4 py-2.5 dark:bg-emerald-950/45">
        <div className="flex items-center gap-3.5">
          <div className="flex flex-col items-center leading-none">
            <span className="text-[10px] font-bold tracking-wider text-muted-foreground uppercase">
              Over
            </span>
            <span className="mt-0.5 text-xl font-extrabold text-foreground tabular-nums">
              {summary.over}
            </span>
          </div>
          <span className="text-sm font-bold text-foreground">
            {runsLabel}
            {wktLabel}
          </span>
        </div>
        <div className="text-right leading-tight tabular-nums">
          <p className="text-sm font-extrabold text-foreground">
            {summary.team} {summary.scoreRuns}/{summary.scoreWickets}
          </p>
          <p className="text-[11px] font-semibold text-muted-foreground">
            CRR: {summary.crr}
          </p>
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-t border-emerald-200/60 px-4 py-2 text-xs text-muted-foreground dark:border-emerald-900/50">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5">
          {summary.batters.map(batter => (
            <span key={batter.name} className="tabular-nums">
              {batter.name} <strong className="font-bold text-foreground">{batter.runs}</strong> ({batter.balls}b)
            </span>
          ))}
        </div>
        <span className="tabular-nums">
          {summary.bowler.name}{" "}
          <strong className="font-bold text-foreground">{summary.bowler.figures}</strong>
        </span>
      </div>
      <p className="border-t border-border/60 bg-card px-4 py-3 text-[13.5px] leading-relaxed text-foreground/90 sm:px-5">
        <strong className="font-bold text-foreground">Over {summary.over} recap: </strong>
        {summary.paragraph}
      </p>
    </div>
  );
}

export function Deliveries({
  matchId,
  side,
  card,
}: {
  matchId: string;
  side: Innings;
  card: Scorecard;
}) {
  const [count, setCount] = useState(18);
  const firstSeq = side.deliveries[0]?.seq;
  const { commentary, isLoading, isError, retry } = useCommentary(matchId, firstSeq);
  const events = side.deliveries.slice(-count).reverse();
  const { summaries, ballContexts } = useMemo(() => buildDeliveryData(side, card), [side, card]);

  return <Card className="gap-0 overflow-hidden rounded-2xl border border-border py-0 ring-0">
    {(isLoading || isError) && (
      <div
        role="status"
        className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-muted/40 px-4 py-2 text-xs text-muted-foreground"
      >
        <span>{isError ? "AI commentary unavailable right now." : "Loading commentary…"}</span>
        {isError && (
          <button type="button" className="font-bold text-accent underline" onClick={() => retry()}>
            Retry
          </button>
        )}
      </div>
    )}
    <div role="list" aria-label="Ball-by-ball feed">
      {events.map((ball, index) => {
        const previous = ball.score.legal_balls - Number(ball.legal);
        const line = commentary[ball.seq];
        const summary = ball.over_complete ? summaries.get(ball.over) : undefined;
        const showDivider = index > 0 && !summary;
        return (
          <div key={ball.seq}>
            {summary && <OverBanner summary={summary} first={index === 0} />}
            <div
              role="listitem"
              className={cn(
                "flex items-start gap-3 px-4 py-3.5 sm:px-5",
                showDivider && "border-t border-border/70",
              )}
            >
              <span className="mt-1.5 w-7 shrink-0 text-xs font-semibold text-muted-foreground tabular-nums">
                {ball.over - 1}.{previous % 6 + 1}
              </span>
              <CommentaryTile ball={ball} />
              <div className="min-w-0 grow">
                <p className="text-[11px] font-bold tracking-wide text-muted-foreground uppercase">
                  {card.names[ball.bowler_id]} to {card.names[ball.striker_id]}, {outcomeHeader(ball)}
                </p>
                {line ? (
                  <p className="mt-1 text-[13px] leading-relaxed text-foreground">
                    <span className="wrap-anywhere">{line.text}</span>
                    {line.source !== "ai" && (
                      <span className="ml-2 inline-block rounded bg-muted px-1.5 py-0.5 align-middle text-[10px] font-bold tracking-wide text-muted-foreground uppercase">
                        Fallback
                      </span>
                    )}
                  </p>
                ) : (
                  <p className="mt-1 text-[13px] leading-relaxed text-foreground">
                    {ballContexts.get(ball.seq)?.paragraph ?? description(ball, card.names)}
                  </p>
                )}
              </div>
            </div>
          </div>
        );
      })}
    </div>
    {count < side.deliveries.length && <Button variant="ghost" className="h-12 rounded-none border-t border-border text-accent" onClick={() => setCount(n => n + 24)}>
      Show earlier balls
    </Button>}
  </Card>;
}
