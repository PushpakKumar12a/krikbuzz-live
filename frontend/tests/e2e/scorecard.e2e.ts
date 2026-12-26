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

test.beforeEach(async ({ page }) => {
  await page.route("**/api/matches/demo/chat?limit=30", route =>
    route.fulfill({ json: { messages: [], next_before: null } }));
  await page.routeWebSocket(/feed=chat$/, socket => socket.onMessage(() => {}));
  await page.route("**/api/matches/demo/commentary?*", route =>
    route.fulfill({ json: { commentary: [] } }));
  await page.route("**/api/matches/demo/summaries?*", route =>
    route.fulfill({ json: { match_id: "demo", cycle: 1, summaries: [] } }));
  await page.route("**/api/matches/demo/prediction-window", route =>
    route.fulfill({ json: { cycle: 1, innings: 1, over: 2 } }));
});

test("dashboard and scorecard update from the same delivery stream", async ({ page }) => {
  let stream: WebSocketRoute | undefined;
  let snapshots = 0;
  await page.route("**/api/matches", route => route.fulfill({ json: [match] }));
  await page.route("**/api/teams", route => route.fulfill({ json: teams.map(t => ({ ...t, players: t.players.map(p => p.name) })) }));
  await page.route("**/api/matches/demo/scorecard?cycle=1", route => {
    snapshots++;
    return route.fulfill({ json: { teams, balls: [first, second] } });
  });
  await page.routeWebSocket(/\/ws\?matchId=demo&since=\d+(&leaderboard=1&fans=1&commentary=1)?$/, socket => {
    stream = socket;
    socket.onMessage(msg => { if (msg === "ping") socket.send(JSON.stringify({ type: "pong" })); });
    if (socket.url().endsWith("since=1")) socket.send(JSON.stringify(second));
  });
  await page.goto("/");
  const rail = page.getByRole("region", { name: "Match centre" });
  await expect(rail).toContainText("10/0");
  await page.getByRole("link", { name: "View match" }).click();
  const nav = page.getByRole("navigation", { name: "Match views" });
  await nav.getByRole("button", { name: "Scorecard" }).click();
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
  await nav.getByRole("button", { name: "Commentary" }).click();
  const feed = page.getByRole("list", { name: "Ball-by-ball feed" });
  await expect(feed.getByRole("listitem")).toHaveCount(3);
  await expect(feed.getByRole("listitem").first()).toContainText("Wide");
  await nav.getByRole("button", { name: "Analytics" }).click();
  const analytics = page.getByRole("region", { name: "Match analytics" });
  await expect(analytics).toContainText("Estimate only");
  await expect(analytics.getByTestId("win-probability-chart")).toBeVisible();
  await expect(analytics.getByTestId("manhattan-chart")).toBeVisible();
  await analytics.getByRole("button", { name: "Worm" }).click();
  await expect(analytics.getByTestId("worm-chart")).toBeVisible();
  await analytics.getByRole("button", { name: "Wickets" }).click();
  await expect(analytics.getByRole("list", { name: "Key match moments" })).toContainText(
    "No moments in this category yet.",
  );
  expect(snapshots).toBe(1);
  expect(await page.evaluate(() => document.body.scrollWidth <= innerWidth)).toBe(true);
});

test("live ranks, private picks and logout share the match centre", async ({ page }) => {
  let stream: WebSocketRoute | undefined;
  const user = { id: "private-id", name: "Anika", role: "fan", email: "fan@example.com" };
  await page.route("**/api/auth/login", route => route.fulfill({ json: { user, token: "test-token" } }));
  await page.route("**/api/auth/me", route => route.fulfill({ json: user }));
  await page.route("**/api/matches", route => route.fulfill({ json: [match] }));
  await page.route("**/api/teams", route => route.fulfill({ json: [] }));
  await page.route("**/api/matches/demo/scorecard?cycle=1", route =>
    route.fulfill({ json: { teams, balls: [first, second] } }));
  await page.route("**/api/matches/demo/leaderboard?cycle=1", route =>
    route.fulfill({ json: { match_id: "demo", cycle: 1, through_seq: 2, entries: [] } }));
  let requests = 0;
  await page.route("**/api/matches/demo/predictions/me?cycle=1", route => {
    expect(route.request().headers().authorization).toBe("Bearer test-token");
    requests++;
    return route.fulfill({ json: {
      cycle: 1, points: 13, correct: 1, scored: 2, accuracy: 50,
      predictions: [
        { innings: 2, over: 1, bucket: "11+", status: "void", actual_runs: null, points: null },
        { innings: 1, over: 2, bucket: "0-5", status: "scored", actual_runs: 9, points: 3 },
        { innings: 1, over: 1, bucket: "6-10", status: "scored", actual_runs: 10, points: 10 },
      ],
    } });
  });
  await page.route("**/api/matches/demo/fan-votes/me?cycle=1", route => route.fulfill({ json: [] }));
  await page.routeWebSocket(/\/ws\?matchId=demo&since=\d+(&leaderboard=1&fans=1&commentary=1)?$/, socket => {
    if (socket.url().includes("leaderboard=1")) stream = socket;
    if (socket.url().includes("since=1")) socket.send(JSON.stringify(second));
  });
  await page.goto("/login");
  await page.getByLabel("Email address").fill(user.email);
  await page.getByLabel("Password", { exact: true }).fill("test-password");
  await page.getByRole("button", { name: "Log in" }).click();
  await page.getByRole("link", { name: "View match" }).click();
  const panel = page.getByRole("region", { name: "Prediction results" });
  await expect(panel.getByRole("button", { name: "Leaderboard" })).toHaveAttribute("aria-expanded", "true");
  await expect(panel.getByRole("img", { name: "No one on the leaderboard yet" })).toBeVisible();
  await expect(panel).toContainText("Rankings appear");
  const emptyHeight = await panel.evaluate(el => el.getBoundingClientRect().height);
  await expect.poll(() => !!stream).toBeTruthy();
  const snapshot = { type: "leaderboard", version: 1, match_id: "demo", cycle: 1, through_seq: 2,
    entries: [{ rank: 1, name: "Rahul", points: 10, correct: 1, scored: 1, accuracy: 100 }] };
  stream!.send(JSON.stringify(snapshot));
  const table = panel.getByRole("table", { name: "Prediction leaderboard" });
  await expect(table).toContainText("Rahul");
  expect(await panel.evaluate(el => el.getBoundingClientRect().height)).toBe(emptyHeight);
  stream!.send(JSON.stringify({ ...snapshot, through_seq: 1, entries: [] }));
  stream!.send(JSON.stringify({ ...second, seq: 3, score: { ...second.score, runs: 16 } }));
  await expect(page.getByRole("region", { name: "Match updates" })).toContainText("16/0");
  await expect(table).toContainText("100%");
  // The entry card and history share a private query to restore a prior pick.
  await expect(page.getByRole("region", { name: "Over prediction" })).toContainText("Pick saved");
  const initialRequests = requests;
  expect(initialRequests).toBeGreaterThan(0);
  if (process.env.EXPECT_PRODUCTION_BUILD) expect(initialRequests).toBe(1);
  await panel.getByRole("button", { name: "My picks" }).click();
  await expect(panel).toContainText("50%");
  await expect(panel).toContainText("Exact pick streak · 0");
  await expect(panel).toContainText("Best this match · 1");
  await expect(panel.getByRole("list", { name: "Achievements" })).toContainText("Earned On target");
  await expect(panel.getByRole("table")).toContainText("Void");
  expect(requests).toBe(initialRequests);
  expect(await page.evaluate(() => document.body.scrollWidth <= innerWidth)).toBe(true);
  await page.getByRole("button", { name: user.name }).click();
  await page.getByRole("menuitem", { name: "Log out" }).click();
  await expect(panel.getByRole("link", { name: "Log in" })).toBeVisible();
  await expect(panel.getByRole("table")).toHaveCount(0);
});
