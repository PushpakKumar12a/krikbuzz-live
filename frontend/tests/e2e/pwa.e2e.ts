import { expect, test, type WebSocketRoute } from "@playwright/test";

const match = {
  id: "demo",
  home_team: "Mumbai Breakers",
  away_team: "Bengaluru Blaze",
  status: "live",
  overs_limit: 20,
  last_seq: 1,
};

const ball = {
  type: "ball",
  match_id: "demo",
  seq: 1,
  cycle: 1,
  innings: 1,
  batting_team: "MBR",
  runs: 4,
  wicket: null,
  legal: true,
  over: 1,
  striker_id: 1,
  non_striker_id: 2,
  bowler_id: 12,
  dismissed_id: null,
  bat_runs: 4,
  extras: { wides: 0, no_balls: 0, byes: 0, leg_byes: 0 },
  free_hit: false,
  over_complete: false,
  over_runs: 4,
  innings_complete: false,
  result: null,
  score: {
    runs: 4,
    wickets: 0,
    overs: "0.1",
    legal_balls: 1,
    current_rate: 24,
    target: null,
    required_rate: null,
  },
};

const teams = [
  { code: "MBR", name: "Mumbai Breakers", players: [{ id: 1, name: "Kabir Rao" }, { id: 2, name: "Amar Nair" }] },
  { code: "BLR", name: "Bengaluru Blaze", players: [{ id: 12, name: "Akash Kumar" }] },
];

test("serves valid web manifest, icons and service worker headers", async ({ request }) => {
  const manifestRes = await request.get("/manifest.webmanifest");
  expect(manifestRes.status()).toBe(200);
  const manifest = await manifestRes.json();
  expect(manifest.name).toBe("Krikbuzz Live");
  expect(manifest.display).toBe("standalone");
  expect(manifest.start_url).toBe("/");
  expect(manifest.icons.length).toBeGreaterThanOrEqual(3);
  for (const icon of manifest.icons) {
    const iconRes = await request.get(icon.src);
    expect(iconRes.status()).toBe(200);
    expect(iconRes.headers()["content-type"]).toContain("image/png");
  }

  const swRes = await request.get("/sw.js");
  expect(swRes.status()).toBe(200);
  expect(swRes.headers()["cache-control"]).toContain("no-store");
  expect(swRes.headers()["content-type"]).toContain("javascript");
});

test("persists scorecard in IndexedDB for offline reload and never caches private routes", async ({ page, context }) => {
  let failApi = false;
  await page.route("**/api/matches/demo/chat?limit=30", route =>
    failApi ? route.abort("internetdisconnected") : route.fulfill({ json: { messages: [], next_before: null } }));
  await page.route("**/api/matches/demo/commentary?*", route =>
    failApi ? route.abort("internetdisconnected") : route.fulfill({ json: { commentary: [] } }));
  await page.route("**/api/matches/demo/summaries?*", route =>
    failApi ? route.abort("internetdisconnected") : route.fulfill({ json: { summaries: [] } }));
  await page.route("**/api/matches/demo/prediction-window", route =>
    failApi ? route.abort("internetdisconnected") : route.fulfill({ json: { cycle: 1, innings: 1, over: 2 } }));
  await page.route("**/api/matches", route =>
    failApi ? route.abort("internetdisconnected") : route.fulfill({ json: [match] }));
  await page.route("**/api/teams", route =>
    failApi ? route.abort("internetdisconnected") : route.fulfill({ json: teams.map(t => ({ ...t, players: t.players.map(p => p.name) })) }));
  await page.route("**/api/matches/demo/scorecard?*", route =>
    failApi ? route.abort("internetdisconnected") : route.fulfill({ json: { teams, balls: [ball] } }));

  const sockets: WebSocketRoute[] = [];
  await page.routeWebSocket(/\/ws\?matchId=demo&since=\d+&leaderboard=1&fans=1&commentary=1$/, socket => {
    sockets.push(socket);
    socket.onMessage(message => {
      if (message === "ping") socket.send(JSON.stringify({ type: "pong" }));
    });
  });

  await page.goto("/matches/demo");
  await page.evaluate(() => navigator.serviceWorker.ready);
  sockets.at(-1)!.send(JSON.stringify(ball));

  const panel = page.getByRole("region", { name: "Match updates" });
  await expect(panel).toContainText("4/0");
  await expect(panel.getByRole("status")).toHaveText("Live");
  await expect(page.getByRole("rowheader", { name: /Kabir Rao/ })).toBeVisible();

  await expect.poll(async () => {
    return page.evaluate(async () => {
      const db = await new Promise<IDBDatabase | null>(resolve => {
        const req = indexedDB.open("krikbuzz-offline", 1);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
      });
      if (!db) return null;
      return await new Promise<number | null>(resolve => {
        const tx = db.transaction("matches", "readonly");
        const req = tx.objectStore("matches").get("demo");
        req.onsuccess = () => {
          db.close();
          resolve(req.result?.card ? req.result.ball.seq : null);
        };
        req.onerror = () => {
          db.close();
          resolve(null);
        };
      });
    });
  }).toBe(1);

  await expect.poll(async () => {
    return page.evaluate(async () => {
      const cache = await caches.open("krikbuzz-pages-v1");
      return !!(await cache.match("/matches/demo"));
    });
  }).toBe(true);

  const cachedUrls = await page.evaluate(async () => {
    const names = await caches.keys();
    const urls: string[] = [];
    for (const name of names) {
      const cache = await caches.open(name);
      for (const req of await cache.keys()) urls.push(new URL(req.url).pathname);
    }
    return urls;
  });
  expect(cachedUrls.some(url => url.startsWith("/api/"))).toBe(false);
  expect(cachedUrls).not.toContain("/login");
  expect(cachedUrls).not.toContain("/signup");

  failApi = true;
  await context.setOffline(true);
  await page.reload();

  const offlinePanel = page.getByRole("region", { name: "Match updates" });
  await expect(offlinePanel).toContainText("4/0");
  await expect(offlinePanel).toContainText("Offline");
  await expect(offlinePanel).toContainText("Updated");
  await expect(offlinePanel).not.toContainText("Live");
  await expect(page.getByText(/Offline cached scorecard from/i)).toBeVisible();
  await expect(page.getByRole("rowheader", { name: /Kabir Rao/ })).toBeVisible();

  failApi = false;
  await context.setOffline(false);
  await expect.poll(() => sockets.length).toBeGreaterThanOrEqual(2);
  const reconnected = sockets.at(-1)!;
  reconnected.send(JSON.stringify(ball));
  reconnected.send(JSON.stringify({ ...ball, seq: 2, score: { ...ball.score, runs: 8, legal_balls: 2, overs: "0.2" } }));
  await expect(offlinePanel).toContainText("8/0");
  await expect(offlinePanel.getByRole("status")).toHaveText("Live");
});
