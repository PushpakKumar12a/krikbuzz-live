import { expect, test, type Page, type WebSocketRoute } from "@playwright/test";

const user = { id: "fan-1", role: "fan", name: "Aditi", email: "fan@example.com" };
const ball = {
  type: "ball", match_id: "demo", seq: 7, cycle: 3, innings: 1, over: 2, batting_team: "MBR",
  striker_id: 1, non_striker_id: 2, bowler_id: 3, dismissed_id: null,
  runs: 1, bat_runs: 1, wicket: null, legal: true, over_complete: false, over_runs: 1,
  extras: { wides: 0, no_balls: 0, byes: 0, leg_byes: 0 },
  free_hit: false, innings_complete: false, result: null,
  score: { runs: 8, wickets: 0, overs: "1.1", legal_balls: 7, target: null, current_rate: 6.86, required_rate: null },
};
function chat(seq: number, text: string) {
  return { type: "chat", version: 1, match_id: "demo", seq, name: user.name, text, sent_at: "2026-12-23T10:00:00Z" };
}

async function openMatch(page: Page) {
  let scores: WebSocketRoute;
  const chats: WebSocketRoute[] = [];
  await page.route("**/api/auth/login", route => route.fulfill({ json: { user, token: "test-token" } }));
  await page.route("**/api/auth/me", route => route.fulfill({ json: user }));
  await page.route("**/api/matches", route => route.fulfill({ json: [{
    id: "demo", home_team: "Mumbai Breakers", away_team: "Bengaluru Blaze", status: "live",
    last_seq: 7, overs_limit: 20,
  }] }));
  await page.route("**/api/teams", route => route.fulfill({ json: [] }));
  await page.route("**/api/matches/demo/scorecard?*", route => route.fulfill({ status: 503 }));
  await page.route("**/api/matches/demo/chat?limit=30", route =>
    route.fulfill({ json: { messages: [chat(2, "Great catch!")], next_before: 2 } }));
  await page.route("**/api/matches/demo/chat?limit=30&before=2", route =>
    route.fulfill({ json: { messages: [chat(1, "Opening ball")], next_before: null } }));
  await page.routeWebSocket(/\/ws\?matchId=demo&since=\d+&feed=chat$/, socket => {
    chats.push(socket);
    socket.onMessage(() => socket.send(JSON.stringify({ type: "pong" })));
  });
  await page.route("**/api/matches/demo/fan-votes/me?cycle=3", route => route.fulfill({ json: [] }));
  await page.routeWebSocket(/\/ws\?matchId=demo&since=\d+&leaderboard=1&fans=1&commentary=1$/, socket => {
    scores = socket;
    socket.onMessage(() => socket.send(JSON.stringify({ type: "pong" })));
    if (socket.url().includes("since=6&")) socket.send(JSON.stringify(ball));
  });
  await page.route("**/api/matches/demo/prediction-window", route =>
    route.fulfill({ json: { cycle: 3, innings: 1, over: 3 } }));
  await page.route("**/api/matches/demo/predictions/me?cycle=3", route =>
    route.fulfill({ json: { cycle: 3, points: 0, scored: 0, correct: 0, accuracy: null, predictions: [] } }));
  await page.goto("/matches/demo");
  const entry = page.getByRole("region", { name: "Over prediction" });
  const room = page.getByRole("region", { name: "Fan chat" });
  await expect(room).toContainText("Great catch!");
  await entry.getByRole("link", { name: "Log in to predict" }).click();
  await page.getByLabel("Email address").fill(user.email);
  await page.getByLabel("Password", { exact: true }).fill("test-password");
  await page.getByRole("button", { name: "Log in" }).click();
  await expect(page).toHaveURL("/matches/demo");
  await expect(entry).toContainText("Over 3");
  await expect(room.getByRole("status").first()).toHaveText("Live");
  return { entry, room, chats, deliver: (data: object) => scores.send(JSON.stringify(data)) };
}

test("team vote stays in Fan votes while chat reactions burst floating emoji bubbles", async ({ page }) => {
  const { deliver, room } = await openMatch(page);
  const panel = page.getByRole("region", { name: "Fan votes" });
  const votes: object[] = [];
  const counts = { fire: 1, clap: 0, wow: 0, heart: 0, home: 0, away: 2 };
  const tally = { type: "fans", version: 1, match_id: "demo", cycle: 3, innings: 1, over: 2, counts };
  await page.route("**/api/matches/demo/fan-votes/me?cycle=3", route => route.fulfill({ json: votes }));
  await page.route("**/api/matches/demo/fan-votes", route => {
    expect(route.request().headers().authorization).toBe("Bearer test-token");
    const body = route.request().postDataJSON();
    votes.push(body);
    counts[body.choice as keyof typeof counts]++;
    deliver(tally);
    return route.fulfill({ json: body });
  });
  deliver(tally);
  await expect(panel.getByRole("button", { name: /Fire/ })).toHaveCount(0);
  const home = panel.getByRole("button", { name: /Mumbai/ });
  await home.click();
  await expect(home).toHaveAttribute("aria-pressed", "true");
  await expect(home).toContainText("33%");
  expect(votes).toEqual([{ cycle: 3, choice: "home" }]);

  await room.getByRole("button", { name: "Open reactions" }).click();
  const picker = room.getByRole("group", { name: "Emoji reactions" });
  await expect(picker).toBeVisible();
  await picker.getByRole("button", { name: "React with Fire" }).click();
  const bubbles = page.getByTestId("reaction-bubbles");
  await expect(bubbles).toHaveCSS("z-index", "50");
  await expect(bubbles.locator('[data-reaction-bubble="🔥"]')).toHaveCount(7);
  await expect(bubbles).toHaveCount(0, { timeout: 6000 });
  await page.keyboard.press("Escape");
  await expect(picker).toHaveCount(0);

  deliver({ ...ball, over: 3, seq: 8 });
  deliver({ ...tally, over: 3 });
  deliver(tally);
  await expect(home).toBeDisabled();
  await expect(page.getByRole("region", { name: "Match updates" })).toContainText("8/0");
  expect(await page.evaluate(() => document.body.scrollWidth <= innerWidth)).toBe(true);
});

test("saves a cycle-specific pick, shows history and locks on an illegal first ball", async ({ page }) => {
  const { entry, deliver } = await openMatch(page);
  let posts = 0;
  await page.route("**/api/matches/demo/predictions?cycle=3", async route => {
    expect(route.request().headers().authorization).toBe("Bearer test-token");
    expect(route.request().postDataJSON()).toEqual({ innings: 1, over: 3, bucket: "6-10" });
    posts++;
    await page.route("**/api/matches/demo/predictions/me?cycle=3", r => r.fulfill({ json: {
      cycle: 3, correct: 0, points: 0, scored: 0, accuracy: null,
      predictions: [{ innings: 1, over: 3, bucket: "6-10", status: "pending", points: null, actual_runs: null }],
    } }));
    await route.fulfill({ json: { cycle: 3, innings: 1, over: 3, bucket: "6-10" } });
  });
  const lock = entry.getByRole("button", { name: "Lock pick" });
  await expect(lock).toBeDisabled();
  await entry.getByRole("button", { name: /6–10/ }).click();
  await lock.click();
  await expect(entry).toContainText("Pick saved");
  await expect(entry.getByRole("button", { name: /11\+/ })).toBeDisabled();
  await page.getByRole("button", { name: "My picks" }).click();
  await expect(page.getByRole("table", { name: "Prediction history" })).toContainText("Pending");
  await page.route("**/api/matches/demo/prediction-window", async route => {
    await new Promise(resolve => setTimeout(resolve, 150));
    await route.fulfill({ json: { cycle: 3, innings: 1, over: 4 } });
  });
  const headingNode = await entry.getByRole("heading", { name: "Predict the over" }).elementHandle();
  deliver({ ...ball, seq: 8, over: 3, legal: false, bat_runs: 0, extras: { ...ball.extras, wides: 1 },
    score: { ...ball.score, legal_balls: 12, overs: "2.0", runs: 9 } });
  await expect(entry).not.toContainText("Loading predictions…");
  await expect(entry).toContainText("Over 4");
  expect(await headingNode!.evaluate(el => el.isConnected)).toBe(true);
  await expect(lock).toBeDisabled();
  await entry.getByRole("button", { name: /11\+/ }).click();
  await page.route("**/api/matches/demo/predictions?cycle=3", route =>
    route.fulfill({ status: 409, json: { detail: "This prediction window is not open" } }));
  await lock.click();
  await expect(entry).toContainText("This over has closed");
  expect(posts).toBe(1);
});

test("an expired chat session can sign in again for the same match", async ({ page }) => {
  const { room } = await openMatch(page);
  await page.route("**/api/matches/demo/chat", route => route.fulfill({ status: 401 }));
  await room.getByLabel("Chat message").fill("Great fielding!");
  await room.getByRole("button", { name: "Send message" }).click();
  await room.getByRole("link", { name: "Log in to chat" }).click();
  await expect(page).toHaveURL("/login?match=demo");
  await expect(page.getByLabel("Email address")).toBeVisible();
});

test("chat paginates, retains rejected drafts and deduplicates live replay", async ({ page }) => {
  const { room, chats } = await openMatch(page);
  const messages = room.getByRole("log");
  await room.getByRole("button", { name: "Earlier messages" }).click();
  await expect(messages).toContainText("Opening ball");
  const field = room.getByLabel("Chat message");
  const send = room.getByRole("button", { name: "Send message" });
  const stream = chats.at(-1)!;
  expect(stream.url()).toContain("since=2&feed=chat");
  let attempts = 0;
  await page.route("**/api/matches/demo/chat", route => {
    expect(route.request().headers().authorization).toBe("Bearer test-token");
    attempts++;
    if (attempts === 1) return route.fulfill({ status: 422 });
    if (attempts === 2) return route.fulfill({ status: 429, headers: { "Retry-After": "2", "Access-Control-Expose-Headers": "Retry-After" } });
    if (attempts === 3) return route.fulfill({ status: 503 });
    const event = chat(3, "Clean strike!");
    expect(route.request().postDataJSON()).toEqual({ text: event.text });
    stream.send(JSON.stringify(event));
    return route.fulfill({ json: event });
  });
  await field.fill("Rejected draft");
  await field.press("Enter");
  await expect(room).toContainText("Message blocked");
  await expect(field).toHaveValue("Rejected draft");
  await expect(messages).not.toContainText("Rejected draft");
  await field.fill("Clean strike!");
  await send.click();
  await expect(room).toContainText("Try again in");
  await expect(send).toBeDisabled();
  await expect(send).toBeEnabled({ timeout: 5000 });
  await send.click();
  await expect(room).toContainText("temporarily unavailable");
  await send.click();
  await expect(field).toHaveValue("");
  await expect(messages.getByText("Clean strike!")).toHaveCount(1);
  await stream.close({ code: 1013 });
  await expect.poll(() => chats.at(-1)?.url()).toContain("since=3&feed=chat");
  const resumed = chats.at(-1)!;
  resumed.send(JSON.stringify(chat(3, "Clean strike!")));
  resumed.send(JSON.stringify(chat(4, "<b>Replay</b>")));
  await expect(messages.getByText("<b>Replay</b>")).toBeVisible();
  await expect(messages.getByText("Clean strike!")).toHaveCount(1);
  expect(await page.evaluate(() => document.body.scrollWidth <= innerWidth)).toBe(true);
});
