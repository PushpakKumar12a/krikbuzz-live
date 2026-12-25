import type { Scorecard } from "@/features/scorecard/scorecard";
import type { Ball } from "@/lib/realtime/balls";

const WICKET_LABELS: Record<string, string> = {
  bowled: "बोल्ड",
  caught: "कैच आउट",
  lbw: "एलबीडब्ल्यू",
  run_out: "रन आउट",
  stumped: "स्टंप आउट",
  hit_wicket: "हिट विकेट",
};

/**
 * Deterministic Hindi commentary rendered strictly from verified delivery facts.
 * Clearly labeled in the UI so it is never mistaken for LLM-generated prose.
 */
export function formatHindiCommentary(ball: Ball, names: Scorecard["names"]): string {
  const bowler = names[ball.bowler_id] ?? "गेंदबाज़";
  const striker = names[ball.striker_id] ?? "बल्लेबाज़";
  const { wides, no_balls, byes, leg_byes } = ball.extras;

  const prefix = ball.wicket
    ? `विकेट! ${names[ball.dismissed_id ?? ball.striker_id] ?? striker} ${WICKET_LABELS[ball.wicket] ?? "आउट"} हुए।`
    : ball.bat_runs === 6
      ? "छक्का!"
      : ball.bat_runs === 4
        ? "चौका!"
        : wides
          ? "वाइड गेंद!"
          : no_balls
            ? "नो-बॉल!"
            : ball.runs === 0
              ? "डॉट बॉल।"
              : `${ball.runs} रन।`;

  const extras: string[] = [];
  if (byes) extras.push(`${byes} बाय`);
  if (leg_byes) extras.push(`${leg_byes} लेग बाय`);
  const extraText = extras.length ? ` (${extras.join(", ")})` : "";
  const freeHit = ball.free_hit ? " फ्री हिट।" : "";

  return `${prefix} ${bowler} से ${striker} को${extraText}${freeHit} स्कोर ${ball.score.runs}/${ball.score.wickets} (${ball.score.overs} ओवर)।`;
}
