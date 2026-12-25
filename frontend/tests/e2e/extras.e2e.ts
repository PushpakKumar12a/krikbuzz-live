import { expect, test } from "@playwright/test";

const teams = [
  { code: "MBR", name: "Mumbai Breakers", players: [{ id: 1, name: "Kabir Rao" }, { id: 2, name: "Amar Nair" }] },
  { code: "BLZ", name: "Bengaluru Blaze", players: [{ id: 3, name: "Ishan Varma" }, { id: 4, name: "Neil Menon" }] },
];

const balls = [
  {
    type: "ball", match_id: "demo", seq: 1, cycle: 1, innings: 1, over: 1, batting_team: "MBR",
    striker_id: 1, non_striker_id: 2, bowler_id: 3, dismissed_id: null,
    runs: 4, bat_runs: 4, wicket: null, legal: true, over_complete: false, over_runs: 4,
    extras: { wides: 0, no_balls: 0, byes: 0, leg_byes: 0 },
    free_hit: false, innings_complete: false, result: null,
    score: { runs: 4, wickets: 0, overs: "0.1", legal_balls: 1, target: null, current_rate: 24, required_rate: null },
  },
  {
    type: "ball", match_id: "demo", seq: 2, cycle: 1, innings: 1, over: 1, batting_team: "MBR",
    striker_id: 2, non_striker_id: 1, bowler_id: 4, dismissed_id: null,
    runs: 1, bat_runs: 1, wicket: null, legal: true, over_complete: false, over_runs: 5,
    extras: { wides: 0, no_balls: 0, byes: 0, leg_byes: 0 },
    free_hit: false, innings_complete: false, result: null,
    score: { runs: 5, wickets: 0, overs: "0.2", legal_balls: 2, target: null, current_rate: 15, required_rate: null },
  },
];

test("hindi and audio commentary, rewind, player comparison and what-if work together", async ({ page, isMobile }) => {
  await page.addInitScript(() => {
    const win = window as unknown as { __spoken: Array<{ text: string; lang: string }> };
    win.__spoken = [];
    Object.defineProperty(window, "speechSynthesis", {
      configurable: true,
      value: {
        speak: (u: { text: string; lang: string }) => { win.__spoken.push({ text: u.text, lang: u.lang }); },
        cancel: () => {},
      },
    });
  });

  await page.route("**/api/matches", route => route.fulfill({ json: [{
    id: "demo", home_team: "Mumbai Breakers", away_team: "Bengaluru Blaze",
    status: "live", last_seq: 2, overs_limit: 20,
  }] }));
  await page.route("**/api/teams", route => route.fulfill({ json: [] }));
  await page.route("**/api/matches/demo/scorecard?*", route => route.fulfill({ json: { teams, balls } }));
  await page.route("**/api/matches/demo/chat?limit=30", route =>
    route.fulfill({ json: { messages: [], next_before: null } }));
  await page.route("**/api/matches/demo/commentary?*", route => route.fulfill({ json: { commentary: [] } }));
  await page.route("**/api/matches/demo/summaries?*", route =>
    route.fulfill({ json: { match_id: "demo", cycle: 1, summaries: [] } }));
  await page.route("**/api/matches/demo/prediction-window", route =>
    route.fulfill({ json: { cycle: 1, innings: 1, over: 2 } }));
  await page.routeWebSocket(/\/ws\?matchId=demo&since=\d+&leaderboard=1&fans=1&commentary=1$/, socket => {
    socket.onMessage(msg => { if (msg === "ping") socket.send(JSON.stringify({ type: "pong" })); });
    socket.send(JSON.stringify(balls[0]));
    socket.send(JSON.stringify(balls[1]));
  });

  await page.goto("/matches/demo");

  if (isMobile) await page.getByRole("button", { name: "Ball by ball" }).click();
  await page.getByRole("button", { name: "HI", exact: true }).click();
  const feed = page.getByRole("list", { name: "Ball-by-ball feed" });
  await expect(feed).toContainText("HI · Rule");
  await expect(feed).toContainText("चौका!");
  await page.getByRole("button", { name: "Play commentary" }).first().click();
  const spoken = await page.evaluate(() => (window as unknown as { __spoken: Array<{ text: string; lang: string }> }).__spoken);
  expect(spoken[0]?.lang).toBe("hi-IN");

  const analytics = page.getByRole("region", { name: "Match analytics" });
  await analytics.getByRole("button", { name: "Previous ball" }).click();
  await expect(analytics).toContainText("Rewind · Ball 1 of 2");
  await expect(analytics).toContainText("4/0");
  await analytics.getByRole("button", { name: "Back to latest" }).click();
  await expect(analytics).toContainText("Latest delivery (2 of 2)");

  await analytics.getByRole("button", { name: "Compare" }).click();
  await expect(analytics).toContainText("Strike rate");
  await expect(analytics.getByLabel("First player")).toBeVisible();
  await analytics.getByRole("button", { name: "Bowlers" }).click();
  await expect(analytics).toContainText("Economy");

  await analytics.getByRole("button", { name: "What-if" }).click();
  await expect(analytics).toContainText("Estimate only");
  await expect(analytics).toContainText("Projected total:");
});
