import { z } from "zod";
import { api } from "@/lib/api";
import { ball, type Ball } from "@/lib/realtime/balls";

const team = z.object({
  code: z.string(),
  name: z.string(),
  players: z.array(z.object({ id: z.number().int().positive(), name: z.string() })),
});

const snapshot = z.object({ teams: z.array(team).length(2), balls: z.array(ball).min(1) });
export type Snapshot = z.infer<typeof snapshot>;
export type Team = z.infer<typeof team>;

export async function fetchScorecard(id: string, cycle: number, signal: AbortSignal) {
  const data = await api("matches/" + encodeURIComponent(id) + "/scorecard?cycle=" + cycle, snapshot, { signal });
  if (data.balls.some((event, index) => event.match_id !== id || event.cycle !== cycle ||
    event.seq !== data.balls[0].seq + index)) throw new Error("Inconsistent scorecard");
  return data;
}

interface Batter {
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  dismissal: string | null;
  bowler: number | null;
}

interface Bowler {
  legal: number;
  runs: number;
  wickets: number;
  maidens: number;
  wides: number;
  noBalls: number;
}

export interface Innings {
  team: string;
  batting: Record<number, Batter>;
  bowling: Record<number, Bowler>;
  extras: Ball["extras"];
  chargedThisOver: number;
  deliveries: Ball[];
}

export interface Scorecard {
  teams: Team[];
  names: Record<number, string>;
  innings: Innings[];
}

function newBatter(): Batter {
  return { runs: 0, balls: 0, fours: 0, sixes: 0, dismissal: null, bowler: null };
}

// Project player figures from credited events. The canonical score always comes from the server.
export function appendDelivery(card: Scorecard, event: Ball) {
  const side = card.innings[event.innings - 1] ??= {
    team: event.batting_team, batting: {}, bowling: {}, chargedThisOver: 0, deliveries: [],
    extras: { wides: 0, no_balls: 0, byes: 0, leg_byes: 0 },
  } as Innings;
  const { extras, bat_runs: runs } = event;
  const batter = side.batting[event.striker_id] ??= newBatter();
  side.batting[event.non_striker_id] ??= newBatter();
  batter.runs += runs;
  if (!extras.wides) batter.balls++;
  if (runs === 4) batter.fours++;
  if (runs === 6) batter.sixes++;
  const credited = event.wicket && event.wicket !== "run_out";
  if (event.dismissed_id != null) {
    const out = side.batting[event.dismissed_id];
    out.dismissal = event.wicket;
    out.bowler = credited ? event.bowler_id : null;
  }
  for (const id of [event.next_striker_id, event.next_non_striker_id]) {
    if (id) side.batting[id] ??= newBatter();
  }

  const bowler = side.bowling[event.bowler_id] ??= {
    legal: 0, runs: 0, wickets: 0, maidens: 0, wides: 0, noBalls: 0,
  };
  if (event.legal) bowler.legal++;
  if (credited) bowler.wickets++;
  const charged = runs + extras.wides + extras.no_balls;
  bowler.runs += charged;
  bowler.wides += extras.wides;
  bowler.noBalls += extras.no_balls;
  side.chargedThisOver += charged;
  if (event.over_complete) {
    if (!side.chargedThisOver) bowler.maidens++;
    side.chargedThisOver = 0;
  }
  side.extras.wides += extras.wides;
  side.extras.no_balls += extras.no_balls;
  side.extras.byes += extras.byes;
  side.extras.leg_byes += extras.leg_byes;
  side.deliveries.push(event);
}

export function buildCard(snapshot: Snapshot, pending: Ball[], through: number): Scorecard {
  const names = Object.fromEntries(snapshot.teams.flatMap(t => t.players.map(p => [p.id, p.name])));
  const card: Scorecard = { teams: snapshot.teams, names, innings: [] };
  // The snapshot can race ahead of the socket. Only display events through its applied cursor.
  for (const event of snapshot.balls) {
    if (event.seq > through) break;
    appendDelivery(card, event);
  }
  const last = snapshot.balls.at(-1)!.seq;
  for (const event of pending) {
    if (event.seq > last) appendDelivery(card, event);
  }
  return card;
}

export function overs(legal: number) {
  return Math.floor(legal / 6) + "." + (legal % 6);
}

export function rate(runs: number, balls: number, scale = 6) {
  return balls ? (runs * scale / balls).toFixed(2) : "—";
}

export function outcome(event: Ball) {
  if (event.wicket) return "W";
  const { wides, no_balls, leg_byes, byes } = event.extras;
  const suffix = wides ? "wd" : no_balls ? "nb" : leg_byes ? "lb" : byes ? "b" : "";
  return event.runs + suffix;
}

export function matchSummary(event: Ball, limit: number) {
  const { result, score, batting_team: team } = event;
  if (result) {
    if (!result.winner) return "Match tied";
    const margin = result.by_runs || result.by_wickets;
    return result.winner + " won by " + margin + (result.by_runs ? " run" : " wicket") + (margin === 1 ? "" : "s");
  }
  if (score.target !== null) {
    const runs = score.target - score.runs;
    const balls = limit * 6 - score.legal_balls;
    return team + " need " + runs + (runs === 1 ? " run" : " runs") + " from " + balls + (balls === 1 ? " ball" : " balls");
  }
  if (event.innings_complete) return "Innings break · Target " + (score.runs + 1);
  return team + " batting first";
}
