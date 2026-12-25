import type { Scorecard } from "@/features/scorecard/scorecard";
import type { Ball } from "@/lib/realtime/balls";

export interface OverPoint {
  over: number;
  label: string;
  first?: number;
  second?: number;
  firstTotal?: number;
  secondTotal?: number;
  firstWickets: number;
  secondWickets: number;
}

export interface WinEstimate {
  battingCode: string;
  bowlingCode: string;
  battingName: string;
  bowlingName: string;
  battingPct: number;
  bowlingPct: number;
  method: string;
  finished: boolean;
}

export interface WinProbPoint {
  label: string;
  tooltipLabel: string;
  innings: number;
  over: number;
  score: string;
  teamAPct: number;
  teamBPct: number;
}

export interface WinProbSeries {
  teamACode: string;
  teamBCode: string;
  teamAName: string;
  teamBName: string;
  points: WinProbPoint[];
}

export type TimelineKind = "wicket" | "milestone" | "turning-point" | "result";

export interface TimelineEvent {
  id: string;
  innings: number;
  over: string;
  score: string;
  kind: TimelineKind;
  title: string;
  detail: string;
  seq: number;
}

function teamName(card: Scorecard, code: string) {
  return card.teams.find(t => t.code === code)?.name ?? code;
}

export function buildOverSeries(card: Scorecard): OverPoint[] {
  const map = new Map<number, OverPoint>();
  const touch = (over: number) => {
    let row = map.get(over);
    if (!row) {
      row = { over, label: `Ov ${over}`, firstWickets: 0, secondWickets: 0 };
      map.set(over, row);
    }
    return row;
  };

  card.innings.forEach((inn, idx) => {
    const isFirst = idx === 0;
    for (const ball of inn.deliveries) {
      const row = touch(ball.over);
      if (isFirst) {
        row.first = ball.over_runs;
        row.firstTotal = ball.score.runs;
        if (ball.wicket) row.firstWickets++;
      } else {
        row.second = ball.over_runs;
        row.secondTotal = ball.score.runs;
        if (ball.wicket) row.secondWickets++;
      }
    }
  });

  return [...map.values()].sort((a, b) => a.over - b.over);
}

function computeBattingWinPct(
  last: Ball,
  oversLimit: number,
): { battingPct: number; method: string; finished: boolean } {
  if (last.result) {
    if (!last.result.winner) {
      return { battingPct: 50, method: "Final result (tie).", finished: true };
    }
    return {
      battingPct: last.result.winner === last.batting_team ? 100 : 0,
      method: "Final result.",
      finished: true,
    };
  }

  const parRate = oversLimit <= 10 ? 9.0 : oversLimit <= 20 ? 8.0 : 5.8;
  const wicketsInHand = Math.max(0, 10 - last.score.wickets);
  const resourceFactor = Math.max(0.3, 0.35 + 0.065 * wicketsInHand);

  let z = 0;
  let method: string;
  if (last.score.target !== null) {
    const ballsLeft = Math.max(0, oversLimit * 6 - last.score.legal_balls);
    const needed = Math.max(0, last.score.target - last.score.runs);
    if (needed === 0) z = 6;
    else if (ballsLeft === 0 || wicketsInHand === 0) z = -6;
    else {
      const reqRate = (needed * 6) / ballsLeft;
      const achievableRate = parRate * resourceFactor;
      z = 0.45 * (achievableRate - reqRate);
    }
    method = "Estimated from chase target, balls left, and wickets in hand (logistic heuristic).";
  } else {
    const crr = last.score.current_rate ?? parRate;
    const adjusted = crr * resourceFactor;
    z = 0.35 * (adjusted - parRate * 0.85);
    method = "Estimated from current run rate and wickets in hand vs format par (heuristic).";
  }

  const raw = 100 / (1 + Math.exp(-z));
  return {
    battingPct: Math.round(Math.min(95, Math.max(5, raw))),
    method,
    finished: false,
  };
}

/**
 * Simple, documented logistic heuristic using run rate, balls remaining and wickets in hand.
 * Always presented explicitly as an estimate — not a statistical forecast or guarantee.
 */
export function estimateWinProbability(card: Scorecard, oversLimit: number): WinEstimate | null {
  const active = card.innings.at(-1);
  const last = active?.deliveries.at(-1);
  if (!active || !last) return null;

  const battingCode = last.batting_team;
  const bowlingCode = card.teams.find(t => t.code !== battingCode)?.code ?? battingCode;
  const battingName = teamName(card, battingCode);
  const bowlingName = teamName(card, bowlingCode);
  const { battingPct, method, finished } = computeBattingWinPct(last, oversLimit);

  return {
    battingCode,
    bowlingCode,
    battingName,
    bowlingName,
    battingPct,
    bowlingPct: 100 - battingPct,
    method,
    finished,
  };
}

export function buildWinProbabilitySeries(
  card: Scorecard,
  oversLimit: number,
): WinProbSeries | null {
  const firstInnings = card.innings[0];
  if (!firstInnings?.deliveries.length) return null;

  const teamACode = firstInnings.team;
  const teamBCode = card.teams.find(t => t.code !== teamACode)?.code ?? teamACode;
  const teamAName = teamName(card, teamACode);
  const teamBName = teamName(card, teamBCode);
  const points: WinProbPoint[] = [];

  card.innings.forEach((inn, idx) => {
    const inningsNo = idx + 1;
    const perOver = new Map<number, Ball>();
    for (const ball of inn.deliveries) {
      perOver.set(ball.over, ball);
    }
    const overs = [...perOver.keys()].sort((a, b) => a - b);
    for (const over of overs) {
      const ball = perOver.get(over)!;
      const { battingPct } = computeBattingWinPct(ball, oversLimit);
      const teamAPct = ball.batting_team === teamACode ? battingPct : 100 - battingPct;
      points.push({
        label: inningsNo === 1 ? `1·${over}` : `2·${over}`,
        tooltipLabel: `${inningsNo === 1 ? "1st" : "2nd"} innings · Over ${over}`,
        innings: inningsNo,
        over,
        score: `${ball.score.runs}/${ball.score.wickets}`,
        teamAPct,
        teamBPct: 100 - teamAPct,
      });
    }
  });

  if (!points.length) return null;
  return { teamACode, teamBCode, teamAName, teamBName, points };
}

export function buildTimeline(card: Scorecard): TimelineEvent[] {
  const events: TimelineEvent[] = [];

  card.innings.forEach((inn, idx) => {
    const inningsNo = idx + 1;
    const team = teamName(card, inn.team);
    const batterRuns: Record<number, number> = {};
    const batterMilestones = new Set<string>();
    const teamMilestones = new Set<number>();
    let overWickets = 0;

    for (const ball of inn.deliveries) {
      const prevTeam = ball.score.runs - ball.runs;
      for (const mark of [50, 100, 150, 200, 250]) {
        if (prevTeam < mark && ball.score.runs >= mark && !teamMilestones.has(mark)) {
          teamMilestones.add(mark);
          events.push({
            id: `t-${ball.seq}-${mark}`,
            innings: inningsNo,
            over: ball.score.overs,
            score: `${ball.score.runs}/${ball.score.wickets}`,
            kind: "milestone",
            title: `${team} reach ${mark}`,
            detail: `Brought up in over ${ball.over}.`,
            seq: ball.seq,
          });
        }
      }

      const prevBat = batterRuns[ball.striker_id] ?? 0;
      const nextBat = prevBat + ball.bat_runs;
      batterRuns[ball.striker_id] = nextBat;
      for (const mark of [50, 100]) {
        const key = `${ball.striker_id}-${mark}`;
        if (prevBat < mark && nextBat >= mark && !batterMilestones.has(key)) {
          batterMilestones.add(key);
          const name = card.names[ball.striker_id] ?? `Batter ${ball.striker_id}`;
          events.push({
            id: `b-${ball.seq}-${mark}`,
            innings: inningsNo,
            over: ball.score.overs,
            score: `${ball.score.runs}/${ball.score.wickets}`,
            kind: "milestone",
            title: `${name} reaches ${mark}`,
            detail: `Individual ${mark === 50 ? "half-century" : "century"} in innings ${inningsNo}.`,
            seq: ball.seq,
          });
        }
      }

      if (ball.wicket) {
        overWickets++;
        const out = ball.dismissed_id != null ? card.names[ball.dismissed_id] : card.names[ball.striker_id];
        const bowler = card.names[ball.bowler_id] ?? `Bowler ${ball.bowler_id}`;
        events.push({
          id: `w-${ball.seq}`,
          innings: inningsNo,
          over: ball.score.overs,
          score: `${ball.score.runs}/${ball.score.wickets}`,
          kind: "wicket",
          title: `WICKET · ${out ?? "Batter"}`,
          detail: `${ball.wicket.replace("_", " ")} off ${bowler}.`,
          seq: ball.seq,
        });
      }

      if (ball.over_complete) {
        if (ball.over_runs >= 15 || overWickets >= 2) {
          const bowler = card.names[ball.bowler_id] ?? `Bowler ${ball.bowler_id}`;
          const label =
            overWickets >= 2
              ? `${overWickets} wickets in over ${ball.over}`
              : `Big over: ${ball.over_runs} runs in over ${ball.over}`;
          events.push({
            id: `tp-${ball.seq}`,
            innings: inningsNo,
            over: ball.score.overs,
            score: `${ball.score.runs}/${ball.score.wickets}`,
            kind: "turning-point",
            title: label,
            detail: `Bowled by ${bowler} (${ball.over_runs} runs, ${overWickets} ${overWickets === 1 ? "wicket" : "wickets"}).`,
            seq: ball.seq,
          });
        }
        overWickets = 0;
      }

      if (ball.result) {
        const title = ball.result.winner
          ? `${teamName(card, ball.result.winner)} win`
          : "Match tied";
        const detail = ball.result.winner
          ? ball.result.by_runs
            ? `Won by ${ball.result.by_runs} ${ball.result.by_runs === 1 ? "run" : "runs"}.`
            : `Won by ${ball.result.by_wickets} ${ball.result.by_wickets === 1 ? "wicket" : "wickets"}.`
          : "Scores finished level.";
        events.push({
          id: `res-${ball.seq}`,
          innings: inningsNo,
          over: ball.score.overs,
          score: `${ball.score.runs}/${ball.score.wickets}`,
          kind: "result",
          title,
          detail,
          seq: ball.seq,
        });
      } else if (ball.innings_complete && inningsNo === 1) {
        events.push({
          id: `br-${ball.seq}`,
          innings: 1,
          over: ball.score.overs,
          score: `${ball.score.runs}/${ball.score.wickets}`,
          kind: "result",
          title: "Innings break",
          detail: `${team} set a target of ${ball.score.runs + 1}.`,
          seq: ball.seq,
        });
      }
    }
  });

  return events.sort((a, b) => b.seq - a.seq);
}
