import { expect, test, type Page, type WebSocketRoute } from "@playwright/test";

const fixture = {
  id: "demo", home_team: "Mumbai Breakers", away_team: "Bengaluru Blaze",
  status: "live", overs_limit: 20, last_seq: 42,
};

function ball(seq: number) {
  return {
    type: "ball", match_id: "demo", seq, cycle: 1, innings: 1, batting_team: "MBR",
    runs: 1, wicket: null, legal: true,
    over: 8, striker_id: 1, non_striker_id: 2, bowler_id: 22, dismissed_id: null, bat_runs: 1,
    extras: { wides: 0, no_balls: 0, byes: 0, leg_byes: 0 }, free_hit: false,
    over_complete: false, over_runs: seq - 42, innings_complete: false, result: null,
    score: { runs: seq, wickets: 2, overs: "7." + (seq - 42), legal_balls: seq, current_rate: 6, target: null, required_rate: null },
  };
}

async function open(page: Page) {
  await page.route("**/api/matches/demo/chat?limit=30", route =>
    route.fulfill({ json: { messages: [], next_before: null } }));
  await page.routeWebSocket(/feed=chat$/, socket => socket.onMessage(() => {}));
  await page.route("**/api/matches/demo/prediction-window", route =>
    route.fulfill({ json: { cycle: 1, innings: 1, over: 9 } }));
  await page.route("**/api/matches", route => route.fulfill({ json: [fixture] }));
  await page.route("**/api/teams", route => route.fulfill({ json: [] }));
  await page.route("**/api/matches/demo/scorecard?*", route => route.fulfill({ status: 503 }));
  const sockets: WebSocketRoute[] = [];
  await page.routeWebSocket(/\/ws\?matchId=demo&since=\d+&leaderboard=1&fans=1&commentary=1$/, socket => {
    sockets.push(socket);
    socket.onMessage(message => {
      if (message === "ping") socket.send(JSON.stringify({ type: "pong" }));
    });
  });
  await page.goto("/matches/demo");
  const panel = page.getByRole("region", { name: "Match updates" });
  await expect(panel).toContainText("Catching up");
  const first = sockets.at(-1)!;
  expect(first.url()).toContain("since=41");
  first.send(JSON.stringify(ball(42)));
  await expect(panel).toContainText("42/2");
  await expect(panel.getByRole("status")).toHaveText("Live");
  return { panel, sockets, first };
}

test("resumes after server closure and browser offline without losing the last score", async ({ page, context }) => {
  const { sockets, panel, first } = await open(page);
  await first.close({ code: 1013 });
  await expect.poll(() => sockets.at(-1)?.url()).toContain("since=42");
  const next = sockets.at(-1)!;
  for (const seq of [42, 43, 43, 44]) next.send(JSON.stringify(ball(seq)));
  await expect(panel).toContainText("44/2");
  await context.setOffline(true);
  await expect(panel).toContainText("Offline");
  await expect(panel).toContainText("44/2");
  await expect(panel).not.toContainText("Live");
  await context.setOffline(false);
  await expect.poll(() => sockets.at(-1)?.url()).toContain("since=44");
  sockets.at(-1)!.send(JSON.stringify(ball(45)));
  await expect(panel).toContainText("45/2");
  await expect(panel.getByRole("status")).toHaveText("Live");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("buffers live deliveries while repairing a gap through HTTP", async ({ page }) => {
  let release!: () => void;
  const wait = new Promise<void>(resolve => { release = resolve; });
  const requests: string[] = [];
  await page.route("**/api/matches/demo/balls?*", async route => {
    requests.push(route.request().url());
    await wait;
    await route.fulfill({ json: { balls: [ball(43), ball(44)] } });
  });
  const { panel, first, sockets } = await open(page);
  const count = sockets.length;
  for (const seq of [44, 45, 44]) first.send(JSON.stringify(ball(seq)));
  await expect(panel).toContainText("Catching up");
  await expect.poll(() => requests.length).toBe(1);
  expect(requests[0]).toContain("since=42");
  await expect(panel).toContainText("42/2");
  release();
  await expect(panel).toContainText("45/2");
  await expect(panel.getByRole("status")).toHaveText("Live");
  expect(requests).toHaveLength(1);
  expect(sockets).toHaveLength(count);
});

test("a failed repair resumes from the last contiguous delivery", async ({ page }) => {
  await page.route("**/api/matches/demo/balls?*", route => route.fulfill({ status: 503 }));
  const { panel, first, sockets } = await open(page);
  first.send(JSON.stringify(ball(44)));
  await expect.poll(() => sockets.at(-1)?.url()).toContain("since=42");
  await expect(panel).toContainText("42/2");
  for (const seq of [43, 44]) sockets.at(-1)!.send(JSON.stringify(ball(seq)));
  await expect(panel).toContainText("44/2");
});
