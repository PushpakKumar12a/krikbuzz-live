import { expect, test, type WebSocketRoute } from "@playwright/test";

const user = { id: "fan-ai", role: "fan", name: "Rhea", email: "rhea@example.com" };
const teams = [
  { code: "MBR", name: "Mumbai Breakers", players: [{ id: 1, name: "Kabir Rao" }, { id: 2, name: "Amar Nair" }] },
  { code: "BLZ", name: "Bengaluru Blaze", players: [{ id: 3, name: "Ishan Varma" }, { id: 4, name: "Neil Menon" }] },
];
const ball = {
  type: "ball", match_id: "demo", seq: 6, cycle: 1, innings: 1, over: 1, batting_team: "MBR",
  striker_id: 1, non_striker_id: 2, bowler_id: 3, dismissed_id: null,
  next_striker_id: 2, next_non_striker_id: 1,
  runs: 4, bat_runs: 4, wicket: null, legal: true, over_complete: true, over_runs: 10,
  extras: { wides: 0, no_balls: 0, byes: 0, leg_byes: 0 },
  free_hit: false, innings_complete: true, result: null,
  score: { runs: 10, wickets: 0, overs: "1.0", legal_balls: 6, target: null, current_rate: 10, required_rate: null },
};

test("ask the match, live commentary upgrades, and innings summaries render with error states", async ({ page }) => {
  let stream: WebSocketRoute | undefined;
  let commentaryCalls = 0;
  let askCalls = 0;

  await page.route("**/api/auth/login", route => route.fulfill({ json: { user, token: "ai-token" } }));
  await page.route("**/api/auth/me", route => route.fulfill({ json: user }));
  await page.route("**/api/matches", route => route.fulfill({ json: [{
    id: "demo", home_team: "Mumbai Breakers", away_team: "Bengaluru Blaze",
    status: "live", last_seq: 6, overs_limit: 1,
  }] }));
  await page.route("**/api/teams", route => route.fulfill({ json: [] }));
  await page.route("**/api/matches/demo/scorecard?*", route => route.fulfill({ json: { teams, balls: [ball] } }));
  await page.route("**/api/matches/demo/chat?limit=30", route =>
    route.fulfill({ json: { messages: [], next_before: null } }));
  await page.routeWebSocket(/feed=chat$/, socket => socket.onMessage(() => {}));
  await page.route("**/api/matches/demo/prediction-window", route =>
    route.fulfill({ json: { cycle: 1, innings: 2, over: 1 } }));
  await page.route("**/api/matches/demo/predictions/me?cycle=1", route =>
    route.fulfill({ json: { cycle: 1, points: 0, scored: 0, correct: 0, accuracy: null, predictions: [] } }));
  await page.route("**/api/matches/demo/fan-votes/me?cycle=1", route => route.fulfill({ json: [] }));
  await page.route("**/api/matches/demo/summaries?*", route =>
    route.fulfill({ json: {
      match_id: "demo", cycle: 1,
      summaries: [{
        cycle: 1, innings: 1, completed_seq: 6, source: "ai", status: "complete",
        highlights: [
          "Mumbai Breakers posted 10/0 in 1.0 overs.",
          "Kabir Rao hit 4 off Ishan Varma.",
          "Over 1 produced 10 runs without a wicket.",
        ],
        updated_at: "2026-12-24T10:00:00+00:00",
      }],
    } }));
  await page.route("**/api/matches/demo/commentary?*", route => {
    commentaryCalls++;
    if (commentaryCalls === 1) return route.fulfill({ status: 503 });
    return route.fulfill({ json: {
      commentary: [{
        type: "commentary", version: 1, match_id: "demo", seq: 6,
        text: "FOUR! Kabir Rao strikes Ishan Varma for 4.",
        source: "fallback", status: "pending",
        updated_at: "2026-12-24T10:00:00+00:00",
      }],
    } });
  });
  await page.routeWebSocket(/\/ws\?matchId=demo&since=\d+&leaderboard=1&fans=1&commentary=1$/, socket => {
    stream = socket;
    socket.onMessage(msg => { if (msg === "ping") socket.send(JSON.stringify({ type: "pong" })); });
    if (socket.url().includes("since=5&")) socket.send(JSON.stringify(ball));
  });
  await page.route("**/api/matches/demo/ask", route => {
    expect(route.request().headers().authorization).toBe("Bearer ai-token");
    askCalls++;
    if (askCalls === 1) return route.fulfill({ status: 503 });
    return route.fulfill({ json: { answer: "Kabir Rao is the top scorer with 4 runs." } });
  });

  await page.goto("/matches/demo");

  // Innings summary renders 3 highlights with AI summary label.
  const summaries = page.getByRole("region", { name: "Innings summaries" });
  await expect(summaries).toContainText("AI summary");
  await expect(summaries.getByRole("listitem")).toHaveCount(3);

  // Commentary shows error + retry, loads fallback, then upgrades live to AI.
  await page.getByRole("navigation", { name: "Match views" }).getByRole("button", { name: "Commentary" }).click();
  const feed = page.getByRole("list", { name: "Ball-by-ball feed" });
  await expect(page.getByText("AI commentary unavailable right now.")).toBeVisible();
  await page.getByRole("button", { name: "Retry", exact: true }).click();
  await expect(feed).toContainText("Fallback");
  await expect(feed).toContainText("FOUR! Kabir Rao strikes Ishan Varma for 4.");

  stream!.send(JSON.stringify({
    type: "commentary", version: 1, match_id: "demo", seq: 6,
    text: "Kabir Rao drives Ishan Varma for four to finish 10/0.",
    source: "ai", status: "complete",
    updated_at: "2026-12-24T10:00:05+00:00",
  }));
  await expect(feed).toContainText("Kabir Rao drives Ishan Varma for four to finish 10/0.");
  await expect(feed).not.toContainText("Fallback");

  // Ask the match: floating button -> popup -> guest -> login -> 503 error -> grounded answer.
  await page.getByRole("button", { name: "Ask AI" }).click();
  const ask = page.getByRole("dialog", { name: "Ask the match" });
  await ask.getByRole("link", { name: "Log in to ask" }).click();
  await page.getByLabel("Email address").fill(user.email);
  await page.getByLabel("Password", { exact: true }).fill("test-password");
  await page.getByRole("button", { name: "Log in" }).click();
  await expect(page).toHaveURL("/matches/demo");

  await page.getByRole("button", { name: "Ask AI" }).click();
  await ask.getByRole("button", { name: "Who is the top scorer?" }).click();
  await expect(ask).toContainText("temporarily unavailable");
  await ask.getByRole("button", { name: "Ask question" }).click();
  await ask.getByRole("list", { name: "Answers" }).waitFor();
  await expect(ask.getByRole("list", { name: "Answers" })).toContainText(
    "Kabir Rao is the top scorer with 4 runs.",
  );
  expect(await page.evaluate(() => document.body.scrollWidth <= innerWidth)).toBe(true);
});

test("supports voice transcription with editable review, permission errors and read-aloud", async ({ page }) => {
  let submittedQuestion = "";
  await page.addInitScript(() => {
    const win = window as unknown as {
      __spoken: string[];
      __cancelled: number;
      __mode: "ok" | "denied";
      SpeechRecognition: new () => unknown;
    };
    win.__spoken = [];
    win.__cancelled = 0;
    win.__mode = "ok";
    win.SpeechRecognition = class {
      lang = "en-US";
      continuous = false;
      interimResults = false;
      maxAlternatives = 1;
      onresult: ((e: unknown) => void) | null = null;
      onerror: ((e: unknown) => void) | null = null;
      onend: (() => void) | null = null;
      start() {
        queueMicrotask(() => {
          if (win.__mode === "denied") {
            this.onerror?.({ error: "not-allowed" });
            this.onend?.();
            return;
          }
          this.onresult?.({
            resultIndex: 0,
            results: { length: 1, 0: { isFinal: true, length: 1, 0: { transcript: "Who is top" } } },
          });
          this.onend?.();
        });
      }
      stop() { this.onend?.(); }
      abort() { this.onend?.(); }
    };
    Object.defineProperty(window, "speechSynthesis", {
      configurable: true,
      value: {
        speak: (u: { text: string }) => { win.__spoken.push(u.text); },
        cancel: () => { win.__cancelled++; },
      },
    });
  });

  await page.route("**/api/auth/login", route => route.fulfill({ json: { user, token: "voice-token" } }));
  await page.route("**/api/auth/me", route => route.fulfill({ json: user }));
  await page.route("**/api/matches", route => route.fulfill({ json: [{
    id: "demo", home_team: "Mumbai Breakers", away_team: "Bengaluru Blaze",
    status: "live", last_seq: 6, overs_limit: 1,
  }] }));
  await page.route("**/api/teams", route => route.fulfill({ json: [] }));
  await page.route("**/api/matches/demo/scorecard?*", route => route.fulfill({ json: { teams, balls: [ball] } }));
  await page.route("**/api/matches/demo/chat?limit=30", route =>
    route.fulfill({ json: { messages: [], next_before: null } }));
  await page.route("**/api/matches/demo/commentary?*", route => route.fulfill({ json: { commentary: [] } }));
  await page.route("**/api/matches/demo/summaries?*", route =>
    route.fulfill({ json: { match_id: "demo", cycle: 1, summaries: [] } }));
  await page.route("**/api/matches/demo/prediction-window", route =>
    route.fulfill({ json: { cycle: 1, innings: 2, over: 1 } }));
  await page.route("**/api/matches/demo/predictions/me?cycle=1", route =>
    route.fulfill({ json: { cycle: 1, points: 0, scored: 0, correct: 0, accuracy: null, predictions: [] } }));
  await page.route("**/api/matches/demo/fan-votes/me?cycle=1", route => route.fulfill({ json: [] }));
  await page.routeWebSocket(/\/ws\?matchId=demo&since=\d+&leaderboard=1&fans=1&commentary=1$/, socket => {
    socket.onMessage(msg => { if (msg === "ping") socket.send(JSON.stringify({ type: "pong" })); });
    socket.send(JSON.stringify(ball));
  });
  await page.route("**/api/matches/demo/ask", route => {
    submittedQuestion = route.request().postDataJSON().question;
    return route.fulfill({ json: { answer: "Kabir Rao leads with 4 runs." } });
  });

  await page.goto("/login?match=demo");
  await page.getByLabel("Email address").fill(user.email);
  await page.getByLabel("Password", { exact: true }).fill("test-password");
  await page.getByRole("button", { name: "Log in" }).click();
  await expect(page).toHaveURL("/matches/demo");

  await page.getByRole("button", { name: "Ask AI" }).click();
  const ask = page.getByRole("dialog", { name: "Ask the match" });
  const input = ask.getByRole("textbox", { name: "Match question" });
  await ask.getByRole("button", { name: "Ask by voice" }).click();
  await expect(input).toHaveValue("Who is top");
  expect(submittedQuestion).toBe("");

  await input.fill("Who is top scorer?");
  await ask.getByRole("button", { name: "Ask question" }).click();
  await expect.poll(() => submittedQuestion).toBe("Who is top scorer?");
  await expect(ask.getByRole("list", { name: "Answers" })).toContainText("Kabir Rao leads with 4 runs.");

  await ask.getByRole("button", { name: "Read answer aloud" }).click();
  const spoken = await page.evaluate(() => (window as unknown as { __spoken: string[] }).__spoken);
  expect(spoken).toEqual(["Kabir Rao leads with 4 runs."]);

  await page.evaluate(() => { (window as unknown as { __mode: string }).__mode = "denied"; });
  await ask.getByRole("button", { name: "Ask by voice" }).click();
  await expect(ask).toContainText("Microphone permission denied");
});
