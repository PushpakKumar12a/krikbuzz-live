import type { Innings, Scorecard } from "@/features/scorecard/scorecard";
import type { Ball } from "@/lib/realtime/balls";

export interface CreaseBatter {
  id: number;
  name: string;
  onStrike: boolean;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  strikeRate: string;
  vsBowlerRuns: number;
  vsBowlerBalls: number;
}

export interface CreaseBowler {
  id: number;
  name: string;
  overs: string;
  maidens: number;
  runs: number;
  wickets: number;
  economy: string;
  dots: number;
  fours: number;
  sixes: number;
  spell: string;
}

export interface CreaseSummary {
  batters: CreaseBatter[];
  bowlers: CreaseBowler[];
  partnershipRuns: number;
  partnershipBalls: number;
  partnershipRate: string;
  lastWicket: { name: string; runs: number; balls: number; score: string; overs: string } | null;
}

export interface OverRibbonItem {
  over: number;
  runs: number;
  wickets: number;
  deliveries: Ball[];
}

export type BreakdownKey = "0" | "1" | "2" | "3" | "4" | "6";

export interface BatterBreakdown {
  id: number;
  name: string;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  strikeRate: number;
  boundaryPct: number;
  dotPct: number;
  rotationPct: number;
  counts: Record<BreakdownKey, number>;
  runsByBucket: Record<BreakdownKey, number>;
}

export type BowlerRowKey = "dots" | "singles" | "fours" | "sixes" | "wickets" | "extras";

export interface BowlerOverCell {
  over: number;
  rows: Record<BowlerRowKey, number>;
  runs: number;
}

export interface BowlerMatrix {
  id: number;
  name: string;
  overs: string;
  maidens: number;
  runs: number;
  wickets: number;
  economy: string;
  cells: BowlerOverCell[];
}

export interface PartnershipEntry {
  key: string;
  leftId: number;
  leftName: string;
  leftRuns: number;
  leftBalls: number;
  rightId: number;
  rightName: string;
  rightRuns: number;
  rightBalls: number;
  runs: number;
  balls: number;
  extras: number;
  unbroken: boolean;
}

export interface OverBadge {
  over: number;
  runs: number;
  wickets: number;
  kind: "big" | "wicket" | "tight" | "normal";
}

function fmtOvers(legal: number) {
  return `${Math.floor(legal / 6)}.${legal % 6}`;
}

function fmtRate(runs: number, balls: number, scale: number) {
  return balls ? ((runs * scale) / balls).toFixed(2) : "0.00";
}

function lastSpell(side: Innings, bowlerId: number): string {
  const own = side.deliveries.filter(d => d.bowler_id === bowlerId);
  if (!own.length) return "0.0-0-0-0";
  let legal = 0;
  let runs = 0;
  let wickets = 0;
  let maidens = 0;
  let overRuns = 0;
  for (const ball of own) {
    if (ball.legal) legal++;
    const charged = ball.bat_runs + ball.extras.wides + ball.extras.no_balls;
    runs += charged;
    overRuns += charged;
    if (ball.wicket && ball.wicket !== "run_out") wickets++;
    if (ball.over_complete) {
      if (overRuns === 0) maidens++;
      overRuns = 0;
    }
  }
  return `${fmtOvers(legal)}-${maidens}-${runs}-${wickets}`;
}

export function computeCreaseSummary(card: Scorecard, side: Innings): CreaseSummary {
  const last = side.deliveries.at(-1);
  if (!last) {
    return { batters: [], bowlers: [], partnershipRuns: 0, partnershipBalls: 0, partnershipRate: "0.00", lastWicket: null };
  }

  const activeBowlerId = last.bowler_id;
  const activeIds = [last.next_striker_id, last.next_non_striker_id].filter(
    (id): id is number => id != null && !!side.batting[id],
  );
  const batterIds = activeIds.length
    ? activeIds
    : [last.striker_id, last.non_striker_id].filter(id => !!side.batting[id]);

  const batters: CreaseBatter[] = batterIds.map(id => {
    const stat = side.batting[id];
    let vsRuns = 0;
    let vsBalls = 0;
    for (const ball of side.deliveries) {
      if (ball.striker_id === id && ball.bowler_id === activeBowlerId) {
        vsRuns += ball.bat_runs;
        if (!ball.extras.wides) vsBalls++;
      }
    }
    return {
      id,
      name: card.names[id] ?? `Batter ${id}`,
      onStrike: id === last.next_striker_id,
      runs: stat.runs,
      balls: stat.balls,
      fours: stat.fours,
      sixes: stat.sixes,
      strikeRate: fmtRate(stat.runs, stat.balls, 100),
      vsBowlerRuns: vsRuns,
      vsBowlerBalls: vsBalls,
    };
  });

  const recentBowlers: number[] = [];
  for (let i = side.deliveries.length - 1; i >= 0 && recentBowlers.length < 2; i--) {
    const id = side.deliveries[i].bowler_id;
    if (!recentBowlers.includes(id)) recentBowlers.push(id);
  }

  const bowlers: CreaseBowler[] = recentBowlers.map(id => {
    const stat = side.bowling[id];
    let dots = 0;
    let fours = 0;
    let sixes = 0;
    for (const ball of side.deliveries) {
      if (ball.bowler_id !== id) continue;
      const charged = ball.bat_runs + ball.extras.wides + ball.extras.no_balls;
      if (ball.legal && charged === 0) dots++;
      if (ball.bat_runs === 4) fours++;
      if (ball.bat_runs === 6) sixes++;
    }
    return {
      id,
      name: card.names[id] ?? `Bowler ${id}`,
      overs: fmtOvers(stat.legal),
      maidens: stat.maidens,
      runs: stat.runs,
      wickets: stat.wickets,
      economy: fmtRate(stat.runs, stat.legal, 6),
      dots,
      fours,
      sixes,
      spell: lastSpell(side, id),
    };
  });

  let lastWicketIdx = -1;
  for (let i = side.deliveries.length - 1; i >= 0; i--) {
    if (side.deliveries[i].wicket) {
      lastWicketIdx = i;
      break;
    }
  }
  const stand = side.deliveries.slice(lastWicketIdx + 1);
  const partnershipRuns = stand.reduce((sum, b) => sum + b.runs, 0);
  const partnershipBalls = stand.reduce((sum, b) => sum + Number(b.legal), 0);

  let lastWicket: CreaseSummary["lastWicket"] = null;
  if (lastWicketIdx >= 0) {
    const w = side.deliveries[lastWicketIdx];
    const outId = w.dismissed_id ?? w.striker_id;
    const outStat = side.batting[outId];
    lastWicket = {
      name: card.names[outId] ?? `Batter ${outId}`,
      runs: outStat?.runs ?? 0,
      balls: outStat?.balls ?? 0,
      score: `${w.score.runs}/${w.score.wickets}`,
      overs: w.score.overs,
    };
  }

  return {
    batters,
    bowlers,
    partnershipRuns,
    partnershipBalls,
    partnershipRate: fmtRate(partnershipRuns, partnershipBalls, 6),
    lastWicket,
  };
}

export function computeRecentOvers(side: Innings, limit = 8): OverRibbonItem[] {
  const map = new Map<number, Ball[]>();
  for (const ball of side.deliveries) {
    let list = map.get(ball.over);
    if (!list) {
      list = [];
      map.set(ball.over, list);
    }
    list.push(ball);
  }
  return [...map.entries()]
    .sort((a, b) => b[0] - a[0])
    .slice(0, limit)
    .map(([over, deliveries]) => ({
      over,
      runs: deliveries.reduce((sum, b) => sum + b.runs, 0),
      wickets: deliveries.filter(b => !!b.wicket).length,
      deliveries,
    }));
}

export function computeBatterBreakdown(card: Scorecard, side: Innings, playerId: number): BatterBreakdown {
  const stat = side.batting[playerId] ?? { runs: 0, balls: 0, fours: 0, sixes: 0 };
  const counts: Record<BreakdownKey, number> = { "0": 0, "1": 0, "2": 0, "3": 0, "4": 0, "6": 0 };
  const runsByBucket: Record<BreakdownKey, number> = { "0": 0, "1": 0, "2": 0, "3": 0, "4": 0, "6": 0 };

  for (const ball of side.deliveries) {
    if (ball.striker_id !== playerId || ball.extras.wides > 0) continue;
    const r = ball.bat_runs;
    const key: BreakdownKey = r === 6 ? "6" : r === 4 ? "4" : r === 3 ? "3" : r === 2 ? "2" : r === 1 ? "1" : "0";
    counts[key]++;
    runsByBucket[key] += r;
  }

  const balls = stat.balls;
  const boundaryBalls = counts["4"] + counts["6"];
  const rotationBalls = counts["1"] + counts["2"] + counts["3"];
  const boundaryRuns = stat.fours * 4 + stat.sixes * 6;

  return {
    id: playerId,
    name: card.names[playerId] ?? `Batter ${playerId}`,
    runs: stat.runs,
    balls,
    fours: stat.fours,
    sixes: stat.sixes,
    strikeRate: balls ? Math.round((stat.runs * 1000) / balls) / 10 : 0,
    boundaryPct: stat.runs ? Math.round((boundaryRuns * 100) / stat.runs) : 0,
    dotPct: balls ? Math.round((counts["0"] * 100) / balls) : 0,
    rotationPct: balls ? Math.round(((rotationBalls + boundaryBalls) * 100) / balls) : 0,
    counts,
    runsByBucket,
  };
}

export function computeBowlerMatrix(card: Scorecard, side: Innings, bowlerId: number): BowlerMatrix {
  const stat = side.bowling[bowlerId];
  const byOver = new Map<number, BowlerOverCell>();
  for (const ball of side.deliveries) {
    if (ball.bowler_id !== bowlerId) continue;
    let cell = byOver.get(ball.over);
    if (!cell) {
      cell = {
        over: ball.over,
        runs: 0,
        rows: { dots: 0, singles: 0, fours: 0, sixes: 0, wickets: 0, extras: 0 },
      };
      byOver.set(ball.over, cell);
    }
    const charged = ball.bat_runs + ball.extras.wides + ball.extras.no_balls;
    cell.runs += charged;
    if (ball.extras.wides || ball.extras.no_balls) cell.rows.extras++;
    if (ball.wicket && ball.wicket !== "run_out") cell.rows.wickets++;
    else if (ball.bat_runs === 6) cell.rows.sixes++;
    else if (ball.bat_runs === 4) cell.rows.fours++;
    else if (ball.bat_runs >= 1) cell.rows.singles++;
    else if (ball.legal && charged === 0) cell.rows.dots++;
  }
  return {
    id: bowlerId,
    name: card.names[bowlerId] ?? `Bowler ${bowlerId}`,
    overs: fmtOvers(stat?.legal ?? 0),
    maidens: stat?.maidens ?? 0,
    runs: stat?.runs ?? 0,
    wickets: stat?.wickets ?? 0,
    economy: fmtRate(stat?.runs ?? 0, stat?.legal ?? 0, 6),
    cells: [...byOver.values()].sort((a, b) => a.over - b.over),
  };
}

export function computePartnerships(card: Scorecard, side: Innings): PartnershipEntry[] {
  const stands: PartnershipEntry[] = [];
  let current: PartnershipEntry | null = null;

  const ensureStand = (ball: Ball, index: number) => {
    const a = ball.striker_id;
    const b = ball.non_striker_id;
    if (
      current &&
      ((current.leftId === a && current.rightId === b) || (current.leftId === b && current.rightId === a))
    ) {
      return current;
    }
    const [leftId, rightId] = a <= b ? [a, b] : [b, a];
    current = {
      key: `${index}-${leftId}-${rightId}`,
      leftId,
      leftName: card.names[leftId] ?? `Batter ${leftId}`,
      leftRuns: 0,
      leftBalls: 0,
      rightId,
      rightName: card.names[rightId] ?? `Batter ${rightId}`,
      rightRuns: 0,
      rightBalls: 0,
      runs: 0,
      balls: 0,
      extras: 0,
      unbroken: true,
    };
    stands.push(current);
    return current;
  };

  side.deliveries.forEach((ball, index) => {
    const stand = ensureStand(ball, index);
    stand.runs += ball.runs;
    if (ball.legal) stand.balls++;
    stand.extras += ball.extras.wides + ball.extras.no_balls + ball.extras.byes + ball.extras.leg_byes;
    if (ball.striker_id === stand.leftId) {
      stand.leftRuns += ball.bat_runs;
      if (!ball.extras.wides) stand.leftBalls++;
    } else {
      stand.rightRuns += ball.bat_runs;
      if (!ball.extras.wides) stand.rightBalls++;
    }
    if (ball.wicket) {
      stand.unbroken = false;
      current = null;
    }
  });

  return stands;
}

export function computeTeamMomentum(side: Innings, limit = 6): OverBadge[] {
  const recent = computeRecentOvers(side, limit).reverse();
  return recent.map(item => ({
    over: item.over,
    runs: item.runs,
    wickets: item.wickets,
    kind: item.wickets > 0 ? "wicket" : item.runs >= 12 ? "big" : item.runs <= 5 ? "tight" : "normal",
  }));
}

export const wagonZones = [
  "Third Man",
  "Point",
  "Cover",
  "Long Off",
  "Long On",
  "Mid-Wicket",
  "Square Leg",
  "Fine Leg",
] as const;

export const pitchLengths = [
  "Full Toss",
  "Yorker",
  "Full Length",
  "Good Length",
  "Short of good length",
  "Short Length",
] as const;

export type PitchLine = "off" | "middle" | "leg";
export type PitchLength = (typeof pitchLengths)[number];

export interface ShotSpike {
  seq: number;
  runs: number;
  bucket: Exclude<BreakdownKey, "0">;
  angleDeg: number;
  radius: number;
  zoneIndex: number;
  zone: (typeof wagonZones)[number];
}

export interface ZoneTotal {
  zoneIndex: number;
  zone: (typeof wagonZones)[number];
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
}

export interface BatterSpatial {
  spikes: ShotSpike[];
  zones: ZoneTotal[];
  productive: ZoneTotal | null;
}

export interface PitchCell {
  balls: number;
  wickets: number;
  runs: number;
}

export interface BowlerPitchMap {
  rhb: Record<PitchLength, Record<PitchLine, PitchCell>>;
  lhb: Record<PitchLength, Record<PitchLine, PitchCell>>;
  hasRhb: boolean;
  hasLhb: boolean;
}

function stableUnit(key: string): number {
  let hash = 2166136261;
  for (let i = 0; i < key.length; i++) {
    hash ^= key.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return ((hash >>> 0) % 10000) / 10000;
}

function isLeftHanded(playerId: number): boolean {
  return playerId % 4 === 0;
}

/**
 * Deterministic spatial projection derived purely from verified delivery outcomes.
 * Used for clearly labeled simulated shot/pitch visualizations until tracking data is stored.
 */
export function computeBatterSpatial(side: Innings, playerId: number): BatterSpatial {
  const zones: ZoneTotal[] = wagonZones.map((zone, zoneIndex) => ({
    zoneIndex,
    zone,
    runs: 0,
    balls: 0,
    fours: 0,
    sixes: 0,
  }));
  const spikes: ShotSpike[] = [];

  for (const ball of side.deliveries) {
    if (ball.striker_id !== playerId || ball.extras.wides > 0 || ball.bat_runs === 0) continue;
    const r = ball.bat_runs;
    const bucket: Exclude<BreakdownKey, "0"> =
      r >= 6 ? "6" : r === 4 ? "4" : r === 3 ? "3" : r === 2 ? "2" : "1";
    const u1 = stableUnit(`${ball.match_id}:${ball.seq}:${playerId}:a`);
    const u2 = stableUnit(`${ball.match_id}:${ball.seq}:${playerId}:r`);
    const zoneIndex = Math.min(7, Math.floor(u1 * 8));
    const sectorStart = zoneIndex * 45;
    const angleDeg = sectorStart + 6 + u2 * 33;
    const radius =
      bucket === "6"
        ? 78 + u2 * 4
        : bucket === "4"
          ? 74 + u2 * 4
          : bucket === "3"
            ? 56 + u2 * 12
            : bucket === "2"
              ? 42 + u2 * 14
              : 28 + u2 * 15;
    spikes.push({
      seq: ball.seq,
      runs: r,
      bucket,
      angleDeg,
      radius,
      zoneIndex,
      zone: wagonZones[zoneIndex],
    });
    const z = zones[zoneIndex];
    z.runs += r;
    z.balls++;
    if (r === 4) z.fours++;
    if (r === 6) z.sixes++;
  }

  const productive = zones.reduce<ZoneTotal | null>(
    (best, z) => (z.runs > 0 && (!best || z.runs > best.runs) ? z : best),
    null,
  );
  return { spikes, zones, productive };
}

function emptyPitchGrid(): Record<PitchLength, Record<PitchLine, PitchCell>> {
  const grid = {} as Record<PitchLength, Record<PitchLine, PitchCell>>;
  for (const length of pitchLengths) {
    grid[length] = {
      off: { balls: 0, wickets: 0, runs: 0 },
      middle: { balls: 0, wickets: 0, runs: 0 },
      leg: { balls: 0, wickets: 0, runs: 0 },
    };
  }
  return grid;
}

export function computeBowlerPitchMap(side: Innings, bowlerId: number): BowlerPitchMap {
  const rhb = emptyPitchGrid();
  const lhb = emptyPitchGrid();
  let hasRhb = false;
  let hasLhb = false;

  for (const ball of side.deliveries) {
    if (ball.bowler_id !== bowlerId) continue;
    const left = isLeftHanded(ball.striker_id);
    const grid = left ? lhb : rhb;
    if (left) hasLhb = true;
    else hasRhb = true;

    const uLen = stableUnit(`${ball.match_id}:${ball.seq}:${bowlerId}:len`);
    const uLine = stableUnit(`${ball.match_id}:${ball.seq}:${bowlerId}:line`);

    let length: PitchLength;
    if (ball.wicket === "bowled" || ball.wicket === "lbw") {
      length = uLen < 0.35 ? "Yorker" : uLen < 0.72 ? "Full Length" : "Good Length";
    } else if (ball.wicket) {
      length = uLen < 0.5 ? "Good Length" : uLen < 0.8 ? "Short of good length" : "Full Length";
    } else if (ball.bat_runs === 6) {
      length = uLen < 0.3 ? "Full Toss" : uLen < 0.65 ? "Full Length" : "Short Length";
    } else if (ball.bat_runs === 4) {
      length = uLen < 0.4 ? "Full Length" : uLen < 0.72 ? "Good Length" : "Short of good length";
    } else {
      const idx =
        uLen < 0.05 ? 0 : uLen < 0.16 ? 1 : uLen < 0.4 ? 2 : uLen < 0.7 ? 3 : uLen < 0.88 ? 4 : 5;
      length = pitchLengths[idx];
    }

    const line: PitchLine =
      ball.wicket === "bowled" || ball.wicket === "lbw"
        ? "middle"
        : uLine < 0.44
          ? "off"
          : uLine < 0.78
            ? "middle"
            : "leg";

    const cell = grid[length][line];
    cell.balls++;
    cell.runs += ball.bat_runs + ball.extras.wides + ball.extras.no_balls;
    if (ball.wicket && ball.wicket !== "run_out") cell.wickets++;
  }

  return { rhb, lhb, hasRhb, hasLhb };
}
