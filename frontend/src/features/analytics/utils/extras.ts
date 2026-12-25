import { overs, rate, type Scorecard } from "@/features/scorecard/scorecard";
import type { Ball } from "@/lib/realtime/balls";

export interface BatterComparisonRow {
  id: number;
  name: string;
  team: string;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  strikeRate: string;
  dismissal: string | null;
}

export interface BowlerComparisonRow {
  id: number;
  name: string;
  team: string;
  overs: string;
  legal: number;
  runs: number;
  wickets: number;
  economy: string;
  wides: number;
  noBalls: number;
}

export interface WhatIfProjection {
  finished: boolean;
  ballsLeft: number;
  additionalRuns: number;
  projectedTotal: number;
  target: number | null;
  outcomeLabel: string;
  projectedWinPct: number;
  battingName: string;
  bowlingName: string;
}

export function allDeliveries(card: Scorecard): Ball[] {
  return card.innings.flatMap(innings => innings.deliveries);
}

export function listBatters(card: Scorecard): BatterComparisonRow[] {
  const rows: BatterComparisonRow[] = [];
  for (const innings of card.innings) {
    for (const [idStr, stats] of Object.entries(innings.batting)) {
      const id = Number(idStr);
      if (stats.balls === 0 && stats.runs === 0 && stats.dismissal === null) continue;
      rows.push({
        id,
        name: card.names[id] ?? `Batter ${id}`,
        team: innings.team,
        runs: stats.runs,
        balls: stats.balls,
        fours: stats.fours,
        sixes: stats.sixes,
        strikeRate: rate(stats.runs, stats.balls, 100),
        dismissal: stats.dismissal,
      });
    }
  }
  return rows.sort((a, b) => b.runs - a.runs || a.balls - b.balls);
}

export function listBowlers(card: Scorecard): BowlerComparisonRow[] {
  const rows: BowlerComparisonRow[] = [];
  for (const innings of card.innings) {
    for (const [idStr, stats] of Object.entries(innings.bowling)) {
      const id = Number(idStr);
      rows.push({
        id,
        name: card.names[id] ?? `Bowler ${id}`,
        team: innings.team,
        overs: overs(stats.legal),
        legal: stats.legal,
        runs: stats.runs,
        wickets: stats.wickets,
        economy: rate(stats.runs, stats.legal, 6),
        wides: stats.wides,
        noBalls: stats.noBalls,
      });
    }
  }
  return rows.sort((a, b) => b.wickets - a.wickets || a.runs - b.runs);
}

/**
 * Deterministic what-if calculator projecting remaining overs at a user-chosen run rate.
 * Clearly labeled as an estimate only — never alters authoritative match state.
 */
export function projectWhatIf(
  card: Scorecard,
  oversLimit: number,
  projectedRunRate: number,
): WhatIfProjection | null {
  const active = card.innings.at(-1);
  const last = active?.deliveries.at(-1);
  if (!active || !last) return null;

  const battingCode = last.batting_team;
  const battingName = card.teams.find(t => t.code === battingCode)?.name ?? battingCode;
  const bowlingName =
    card.teams.find(t => t.code !== battingCode)?.name ?? "Opposition";

  if (last.result || last.innings_complete) {
    const won = last.result?.winner === battingCode;
    return {
      finished: true,
      ballsLeft: 0,
      additionalRuns: 0,
      projectedTotal: last.score.runs,
      target: last.score.target,
      outcomeLabel: last.result
        ? last.result.winner
          ? `${card.teams.find(t => t.code === last.result!.winner)?.name ?? last.result.winner} won`
          : "Match tied"
        : `Innings complete · Target ${last.score.runs + 1}`,
      projectedWinPct: last.result ? (last.result.winner ? (won ? 100 : 0) : 50) : 50,
      battingName,
      bowlingName,
    };
  }

  const ballsLeft = Math.max(0, oversLimit * 6 - last.score.legal_balls);
  const wicketsInHand = Math.max(0, 10 - last.score.wickets);
  const additionalRuns = Math.round((projectedRunRate * ballsLeft) / 6);
  const projectedTotal = last.score.runs + additionalRuns;
  const parRate = oversLimit <= 10 ? 9.0 : oversLimit <= 20 ? 8.0 : 5.8;

  if (last.score.target !== null) {
    const diff = projectedTotal - last.score.target;
    const z = 0.25 * diff + 0.1 * (wicketsInHand - 5);
    const pct = Math.round(Math.min(95, Math.max(5, 100 / (1 + Math.exp(-z)))));
    return {
      finished: false,
      ballsLeft,
      additionalRuns,
      projectedTotal,
      target: last.score.target,
      outcomeLabel:
        diff >= 0
          ? `Projected to chase ${last.score.target} with +${diff} run margin`
          : `Projected ${Math.abs(diff)} ${Math.abs(diff) === 1 ? "run" : "runs"} short of ${last.score.target}`,
      projectedWinPct: pct,
      battingName,
      bowlingName,
    };
  }

  const parTotal = Math.round(parRate * oversLimit);
  const z = 0.08 * (projectedTotal - parTotal) + 0.1 * (wicketsInHand - 5);
  const pct = Math.round(Math.min(95, Math.max(5, 100 / (1 + Math.exp(-z)))));
  return {
    finished: false,
    ballsLeft,
    additionalRuns,
    projectedTotal,
    target: null,
    outcomeLabel: `Projected total ${projectedTotal} (vs ${parTotal} format par)`,
    projectedWinPct: pct,
    battingName,
    bowlingName,
  };
}
