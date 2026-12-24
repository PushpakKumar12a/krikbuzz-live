type PickResult = { status: "pending" | "void" | "scored"; points: number | null };

// History is newest first. Only settled picks count toward runs of exact predictions.
export function progress(picks: PickResult[]) {
  let current = 0;
  let best = 0;
  let scored = 0;
  for (const pick of [...picks].reverse()) {
    if (pick.status !== "scored" || pick.points === null) continue;
    scored++;
    current = pick.points === 10 ? current + 1 : 0;
    best = Math.max(best, current);
  }
  return { current, best, badges: [
    { name: "On target", rule: "1 exact pick", earned: best >= 1 },
    { name: "Hat-trick", rule: "3 exact in a row", earned: best >= 3 },
    { name: "Regular", rule: "5 scored picks", earned: scored >= 5 },
  ] };
}
