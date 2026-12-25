import { expect, test } from "@playwright/test";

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
  runs: 1,
  wicket: null,
  legal: true,
  over: 1,
  striker_id: 1,
  non_striker_id: 2,
  bowler_id: 12,
  dismissed_id: null,
  bat_runs: 1,
  extras: { wides: 0, no_balls: 0, byes: 0, leg_byes: 0 },
  free_hit: false,
  over_complete: false,
  over_runs: 1,
  innings_complete: false,
  result: null,
  score: {
    runs: 1,
    wickets: 0,
    overs: "0.1",
    legal_balls: 1,
    current_rate: 6,
    target: null,
    required_rate: null,
  },
};

test("shows honest unconfigured state when VAPID is unset", async ({ page }) => {
  await page.route("**/api/push/config", route =>
    route.fulfill({ json: { configured: false, public_key: null } }));
  await page.route("**/api/matches", route => route.fulfill({ json: [match] }));
  await page.route("**/api/teams", route => route.fulfill({ json: [] }));
  await page.route("**/api/matches/demo/chat?limit=30", route =>
    route.fulfill({ json: { messages: [], next_before: null } }));
  await page.route("**/api/matches/demo/commentary?*", route =>
    route.fulfill({ json: { commentary: [] } }));
  await page.route("**/api/matches/demo/summaries?*", route =>
    route.fulfill({ json: { summaries: [] } }));
  await page.route("**/api/matches/demo/prediction-window", route =>
    route.fulfill({ json: { cycle: 1, innings: 1, over: 2 } }));
  await page.route("**/api/matches/demo/scorecard?*", route => route.fulfill({ status: 503 }));
  await page.routeWebSocket(/\/ws\?matchId=demo&since=\d+&leaderboard=1&fans=1&commentary=1$/, socket => {
    socket.onMessage(msg => {
      if (msg === "ping") socket.send(JSON.stringify({ type: "pong" }));
    });
    socket.send(JSON.stringify(ball));
  });

  await page.goto("/settings?match=demo");
  const alerts = page.getByRole("region", { name: "Wicket notifications" });
  await expect(alerts).toContainText("Unavailable (not configured)");

  await page.goto("/matches/demo");
  await expect(page.getByRole("region", { name: "Wicket notifications" })).toHaveCount(0);
});

test("enables, disables and unsubscribes wicket alerts for authenticated fan", async ({ page }) => {
  let savedEnabled = false;
  let unsubscribed = false;

  await page.addInitScript(() => {
    Object.defineProperty(Notification, "permission", { configurable: true, get: () => "granted" });
    Notification.requestPermission = async () => "granted";
    const fakeSub = {
      endpoint: "https://fcm.googleapis.com/fcm/send/e2e-token-12345",
      toJSON: () => ({
        endpoint: "https://fcm.googleapis.com/fcm/send/e2e-token-12345",
        keys: { p256dh: "BOr_test_p256dh_key_value_1234567890", auth: "authSecret123456" },
      }),
      unsubscribe: async () => true,
    };
    const fakeReg = {
      pushManager: {
        getSubscription: async () => fakeSub,
        subscribe: async () => fakeSub,
      },
      active: { postMessage: () => {} },
    };
    Object.defineProperty(navigator, "serviceWorker", {
      configurable: true,
      value: {
        register: async () => fakeReg,
        ready: Promise.resolve(fakeReg),
      },
    });
  });

  await page.route("**/api/auth/login", route =>
    route.fulfill({ json: { token: "test-token", user: { id: "00000000-0000-0000-0000-000000000001", name: "Fan One", email: "fan@example.com", role: "fan" } } }));
  await page.route("**/api/matches/demo/predictions/me?cycle=1", route =>
    route.fulfill({ json: { cycle: 1, points: 0, scored: 0, correct: 0, accuracy: null, predictions: [] } }));
  await page.route("**/api/matches/demo/fan-votes/me?cycle=1", route => route.fulfill({ json: [] }));

  await page.route("**/api/push/config", route =>
    route.fulfill({ json: { configured: true, public_key: "AQAB-_8" } }));
  await page.route("**/api/matches/demo/notifications", async route => {
    if (route.request().method() === "POST") {
      const body = route.request().postDataJSON();
      savedEnabled = body.enabled;
      await route.fulfill({ json: { configured: true, enabled: savedEnabled, subscriptions: 1 } });
      return;
    }
    await route.fulfill({ json: { configured: true, enabled: savedEnabled, subscriptions: unsubscribed ? 0 : 1 } });
  });
  await page.route("**/api/push/unsubscribe", async route => {
    unsubscribed = true;
    savedEnabled = false;
    await route.fulfill({ json: { removed: true } });
  });
  await page.route("**/api/auth/me", route =>
    route.fulfill({ json: { id: "00000000-0000-0000-0000-000000000001", name: "Fan One", email: "fan@example.com", role: "fan" } }));
  await page.route("**/api/matches", route => route.fulfill({ json: [match] }));
  await page.route("**/api/teams", route => route.fulfill({ json: [] }));
  await page.route("**/api/matches/demo/chat?limit=30", route =>
    route.fulfill({ json: { messages: [], next_before: null } }));
  await page.route("**/api/matches/demo/commentary?*", route =>
    route.fulfill({ json: { commentary: [] } }));
  await page.route("**/api/matches/demo/summaries?*", route =>
    route.fulfill({ json: { summaries: [] } }));
  await page.route("**/api/matches/demo/prediction-window", route =>
    route.fulfill({ json: { cycle: 1, innings: 1, over: 2 } }));
  await page.route("**/api/matches/demo/scorecard?*", route => route.fulfill({ status: 503 }));
  await page.routeWebSocket(/\/ws\?matchId=demo&since=\d+&leaderboard=1&fans=1&commentary=1$/, socket => {
    socket.onMessage(msg => {
      if (msg === "ping") socket.send(JSON.stringify({ type: "pong" }));
    });
    socket.send(JSON.stringify(ball));
  });

  await page.goto("/login?match=demo");
  await page.getByLabel("Email address").fill("fan@example.com");
  await page.getByLabel("Password", { exact: true }).fill("ValidPass123!");
  await page.getByRole("button", { name: "Log in" }).click();
  await expect(page).toHaveURL(/\/matches\/demo$/);

  await page.getByRole("button", { name: /Fan One/ }).click();
  await page.getByRole("menuitem", { name: "Notifications" }).click();
  await expect(page).toHaveURL(/\/settings#notifications$/);

  const alerts = page.getByRole("region", { name: "Wicket notifications" });
  const toggle = alerts.getByRole("button", { name: "Enable wicket alerts" });
  await expect(toggle).toBeVisible();
  await toggle.click();
  await expect(alerts.getByRole("button", { name: "Wicket alerts on" })).toHaveAttribute("aria-pressed", "true");
  await alerts.getByRole("button", { name: "Wicket alerts on" }).click();
  await expect(alerts.getByRole("button", { name: "Enable wicket alerts" })).toHaveAttribute("aria-pressed", "false");
  await alerts.getByRole("button", { name: "Unsubscribe device" }).click();
  await expect.poll(() => unsubscribed).toBe(true);
});
