import { expect, test, type WebSocketRoute } from "@playwright/test";

const match = { id: "demo", home_team: "Mumbai Breakers", away_team: "Bengaluru Blaze", status: "live", last_seq: 2, overs_limit: 20 };
const teams = [
  { name: match.home_team, code: "MBR", players: [{ id: 1, name: "Kabir Rao" }, { id: 2, name: "Amar Nair" }] },
  { name: match.away_team, code: "BLZ", players: [{ id: 3, name: "Ishan Varma" }, { id: 4, name: "Neil Menon" }] },
];
const first = {
  type: "ball", match_id: "demo", seq: 1, cycle: 1, innings: 1, over: 1,
  batting_team: "MBR", striker_id: 1, non_striker_id: 2, bowler_id: 3,
  dismissed_id: null, wicket: null, legal: true, free_hit: false, result: null,
  runs: 4, bat_runs: 4, extras: { byes: 0, leg_byes: 0, wides: 0, no_balls: 0 },
  over_complete: false, over_runs: 4, innings_complete: false,
  score: { runs: 4, wickets: 0, overs: "0.1", legal_balls: 1, current_rate: 24, required_rate: null, target: null },
};
const second = { ...first, seq: 2, runs: 6, bat_runs: 6, over_runs: 10, next_striker_id: 1, next_non_striker_id: 2,
  score: { ...first.score, runs: 10, overs: "0.2", legal_balls: 2, current_rate: 30 } };

test("dashboard and scorecard update from the same delivery stream", async ({ page, isMobile }) => {
  let stream: WebSocketRoute | undefined;
  let snapshots = 0;
  await page.route("**/api/matches", route => route.fulfill({ json: [match] }));
  await page.route("**/api/teams", route => route.fulfill({ json: teams.map(t => ({ ...t, players: t.players.map(p => p.name) })) }));
  await page.route("**/api/matches/demo/scorecard?cycle=1", route => {
    snapshots++;
    return route.fulfill({ json: { teams, balls: [first, second] } });
  });
  await page.routeWebSocket(/\/ws\?matchId=demo&since=\d+$/, socket => {
    stream = socket;
    socket.onMessage(msg => { if (msg === "ping") socket.send(JSON.stringify({ type: "pong" })); });
    if (socket.url().endsWith("since=1")) socket.send(JSON.stringify(second));
  });
  await page.goto("/");
  const rail = page.getByRole("region", { name: "Match centre" });
  await expect(rail).toContainText("10/0");
  await page.getByRole("link", { name: "View match" }).click();
  const batting = page.getByRole("table", { name: "Batting scorecard" });
  await expect(batting.getByRole("row", { name: /Kabir Rao/ })).toContainText("500.00");
  await expect.poll(() => stream?.url()).toContain("since=2");
  const third = { ...second, seq: 3, runs: 1, legal: false, bat_runs: 0, over_runs: 11,
    extras: { ...first.extras, wides: 1 }, score: { ...second.score, runs: 11, current_rate: 33 } };
  stream!.send(JSON.stringify(third));
  stream!.send(JSON.stringify(third));
  await expect(page.getByRole("region", { name: "Match updates" })).toContainText("11/0");
  await expect(batting).toContainText("500.00");
  await expect(page.getByRole("table", { name: "Bowling scorecard" })).toContainText("33.00");
  if (isMobile) await page.getByRole("button", { name: "Ball by ball" }).click();
  const feed = page.getByRole("list", { name: "Ball-by-ball feed" });
  await expect(feed.getByRole("listitem")).toHaveCount(3);
  await expect(feed.getByRole("listitem").first()).toContainText("Wide");
  expect(snapshots).toBe(1);
  expect(await page.evaluate(() => document.body.scrollWidth <= innerWidth)).toBe(true);
});
