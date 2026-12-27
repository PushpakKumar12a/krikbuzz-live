import { expect, test, type Page } from "@playwright/test";

const fixture = {
  id: "demo", home_team: "Mumbai Breakers", away_team: "Bengaluru Blaze",
  status: "scheduled", overs_limit: 20, last_seq: 0,
};

async function mockMatches(page: Page) {
  await page.route("**/api/matches", route => route.fulfill({ json: [fixture] }));
}

test("public match centre filters, team search, details and theme", async ({ page }) => {
  await mockMatches(page);
  await page.route("**/api/teams", route => route.fulfill({ json: [
    { code: "MBR", name: fixture.home_team, players: ["Kabir Rao"] },
    { code: "BLZ", name: fixture.away_team, players: ["Ishan Varma"] },
  ] }));
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toContainText(fixture.home_team);
  await expect(page.locator('link[rel="icon"][href="/logo.png"]')).toHaveCount(1);
  await expect(page.locator('header [data-slot="logo"]')).toHaveCSS("background-image", /logo\.png/);
  await expect(page.getByText("Upcoming", { exact: true }).last()).toBeVisible();
  expect(await page.evaluate(() => document.body.scrollWidth <= innerWidth)).toBe(true);
  await page.getByRole("button", { name: "Live", exact: true }).click();
  await expect(page.getByText("No matches are live right now.")).toBeVisible();
  await page.getByRole("button", { name: "Show all matches" }).click();
  await page.getByRole("link", { name: "View match" }).click();
  await expect(page.getByText("Kabir Rao")).toBeVisible();
  if (page.viewportSize()!.width < 761) {
    const switcher = page.getByRole("group", { name: "Select team lineup" });
    await expect(page.getByText("Ishan Varma")).toBeHidden();
    await switcher.getByRole("button", { name: fixture.away_team }).click();
    await expect(page.getByText("Ishan Varma")).toBeVisible();
    await expect(page.getByText("Kabir Rao")).toBeHidden();
    await switcher.getByRole("button", { name: fixture.home_team }).click();
    await expect(page.getByText("Kabir Rao")).toBeVisible();
  } else {
    await expect(page.getByRole("group", { name: "Select team lineup" })).toBeHidden();
    await expect(page.getByText("Ishan Varma")).toBeVisible();
  }
  if (page.viewportSize()!.width < 768) {
    await page.getByRole("button", { name: "Open menu" }).click();
    const drawer = page.getByRole("dialog", { name: "Menu" });
    await drawer.getByRole("button", { name: "Teams" }).click();
    await drawer.getByRole("link", { name: "All teams" }).click();
  } else {
    await page.getByRole("button", { name: "Team", exact: true }).click();
    await page.getByRole("menuitem", { name: "All teams" }).click();
  }
  await expect(page).toHaveURL("/teams");
  await expect(page.getByText("Ishan Varma")).toBeVisible();
  if (page.viewportSize()!.width < 768) {
    await page.getByRole("navigation", { name: "Mobile" }).getByRole("link", { name: "Matches" }).click();
  } else {
    await page.getByRole("navigation", { name: "Main" }).getByText("Schedule").click();
  }
  await page.getByRole("searchbox").fill("Chennai");
  await expect(page.getByText("No matching teams in this view.")).toBeVisible();
  await page.getByRole("searchbox").fill("mumbai");
  await expect(page.getByText("Match details")).toBeVisible();
  const background = () => page.evaluate(() => getComputedStyle(document.querySelector("main")!.parentElement!).backgroundColor);
  const lightBackground = await background();
  await page.getByRole("button", { name: "Switch to dark theme" }).click();
  expect(await background()).not.toBe(lightBackground);
  await page.reload();
  await expect(page.getByRole("button", { name: "Switch to light theme" })).toBeVisible();
});

test("dashboard menus, archive filters, highlights and stats", async ({ page }) => {
  await mockMatches(page);
  await page.route("**/api/teams", route => route.fulfill({ json: [
    { code: "MBR", name: fixture.home_team, players: ["Kabir Rao"] },
  ] }));
  await page.goto("/");
  if (page.viewportSize()!.width < 768) {
    const mobileNav = page.getByRole("navigation", { name: "Mobile" });
    await expect(mobileNav.locator("a")).toHaveText(["Home", "Matches", "Series", "Videos", "News"]);
    const burger = page.getByRole("button", { name: "Open menu" });
    await burger.click();
    const drawer = page.getByRole("dialog", { name: "Menu" });
    await expect(drawer).toBeVisible();
    await drawer.getByLabel("Search players, teams or series").fill("mumbai");
    await expect(drawer.getByRole("link", { name: new RegExp(fixture.home_team) }).first()).toHaveAttribute("href", "/teams#MBR");
    await drawer.getByLabel("Search players, teams or series").fill("");
    await drawer.getByRole("button", { name: "Teams" }).click();
    await expect(drawer.getByRole("link", { name: fixture.home_team })).toHaveAttribute("href", "/teams#MBR");
    await page.keyboard.press("Escape");
    await expect(drawer).toHaveCount(0);
    await expect(burger).toBeFocused();
  } else {
    const nav = page.getByRole("navigation", { name: "Main" });
    if (page.viewportSize()!.width >= 1100) {
      for (const width of [1100, 1160, 1440]) {
        await page.setViewportSize({ width, height: 900 });
        expect(await nav.evaluate(node => node.scrollWidth <= node.clientWidth)).toBe(true);
      }
    }
    await expect(nav.locator("button, a")).toHaveText(["Series", "Team", "News", "Schedule", "Archive", "Video", "Rankings", "More"]);
    for (const name of ["Series", "Team", "News", "Video", "Rankings", "More"]) {
      const button = nav.getByRole("button", { name, exact: true });
      await button.click();
      await expect(page.getByRole("menu")).toBeVisible();
      if (name === "Team") await expect(page.getByRole("menuitem", { name: fixture.home_team })).toHaveAttribute("href", "/teams#MBR");
      await page.keyboard.press("Escape");
      await expect(button).toBeFocused();
    }
  }
  const rail = page.getByRole("region", { name: "Match centre" });
  await expect(rail.getByRole("article")).toHaveCount(5);
  const next = page.getByRole("button", { name: "Next matches" });
  if (await next.isVisible()) {
    await next.click();
    await expect(page.getByRole("button", { name: "Previous matches" })).toBeEnabled();
    await expect(rail.getByRole("article").last()).toBeInViewport();
  }
  await rail.getByRole("button", { name: "Results" }).click();
  await expect(rail.getByRole("article")).toHaveCount(4);
  await expect(rail.getByText(fixture.home_team)).toHaveCount(0);
  await rail.getByRole("button", { name: "Upcoming" }).click();
  await expect(rail.getByRole("article")).toHaveCount(1);
  await expect(rail.getByText(fixture.home_team)).toBeInViewport();
  await page.getByRole("button", { name: "Stat for Women’s T20 World Cup" }).click();
  await expect(page.locator("#numbers")).toContainText("3/24");
  await expect(page.locator("#videos a").last()).toHaveAttribute("href", /^https:\/\/www\.icc-cricket\.com\/videos\//);
  if (page.viewportSize()!.width < 768) {
    await page.getByRole("navigation", { name: "Mobile" }).getByRole("link", { name: "Series" }).click();
  } else {
    await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Archive" }).click();
  }
  await expect(page.getByRole("heading", { name: "Match archive" })).toBeVisible();
  await expect(page.getByRole("article")).toHaveCount(4);
});

test("unavailable matches can be retried and an empty list has no fixture", async ({ page }) => {
  await page.route("**/api/matches", route => route.fulfill({ status: 503 }));
  await page.goto("/");
  const retry = page.getByRole("button", { name: "Retry" });
  await expect(retry).toBeVisible();
  await page.route("**/api/matches", route => route.fulfill({ json: [] }));
  await retry.click();
  await expect(page.getByText("No matches are available yet.")).toBeVisible();
  await expect(page.getByText("View match")).toHaveCount(0);
});

test("offline fixtures are marked stale and updated on reconnect", async ({ page, context }) => {
  await mockMatches(page);
  await page.goto("/");
  await expect(page.getByText("View match")).toBeVisible();
  await context.setOffline(true);
  await expect(page.getByText(/Showing the last available update/)).toBeVisible();
  await page.route("**/api/matches", route => route.fulfill({ json: [{ ...fixture, status: "live" }] }));
  await context.setOffline(false);
  await expect(page.getByText(/Showing the last available update/)).toHaveCount(0);
  await expect(page.getByRole("link", { name: /Live T20/ })).toBeVisible();
});

test("signup, logout, login and expired bearer session", async ({ page }) => {
  const user = { id: "test", email: "fan@example.com", name: "Test Fan", role: "fan" };
  const credentials = { email: user.email, password: "local-test-only" };
  const session = { user, token: "test-token" };
  await mockMatches(page);
  await page.route("**/api/auth/signup", route => {
    expect(route.request().postDataJSON()).toEqual({ ...credentials, name: user.name });
    return route.fulfill({ json: session });
  });
  await page.goto("/");
  if (page.viewportSize()!.width < 768) {
    await expect(page.locator("header").getByRole("link", { name: "Sign up" })).toBeHidden();
    await page.getByRole("button", { name: "Open menu" }).click();
    await page.getByRole("dialog", { name: "Menu" }).getByRole("link", { name: "Sign up" }).click();
  } else {
    await page.getByRole("link", { name: "Sign up" }).click();
  }
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByText("Use at least 8 characters.")).toBeVisible();
  await page.getByLabel("Name", { exact: true }).fill(user.name);
  await page.getByLabel("Email address").fill(user.email);
  await page.getByLabel("Password", { exact: true }).fill(credentials.password);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL("/");
  await expect(page.getByText(user.name)).toBeVisible();
  expect(await page.evaluate(() => JSON.stringify([localStorage, sessionStorage]))).not.toContain(session.token);
  await page.route("**/api/auth/refresh", route => route.fulfill({ json: session }));
  await page.route("**/api/auth/logout", route => route.fulfill({ json: { status: "ok" } }));
  await page.reload();
  await expect(page.getByText(user.name)).toBeVisible();
  expect(await page.evaluate(() => JSON.stringify([localStorage, sessionStorage]))).not.toContain(session.token);
  const account = page.getByRole("button", { name: user.name });
  const navbarAvatar = account.locator("span svg");
  const avatar = page.getByRole("img", { name: "Account avatar" });
  // React generates new SVG mask IDs on mount. Compare the rendered artwork instead.
  const artwork = (image = avatar.locator("svg")) => image.evaluate(svg =>
    Array.from(svg.querySelectorAll("rect, path, g"), node =>
      ["fill", "transform", "d"].map(attr => node.getAttribute(attr))),
  );
  await expect(navbarAvatar).toBeVisible();
  await expect(navbarAvatar).toBeInViewport();
  const assigned = await artwork(navbarAvatar);
  expect(assigned.length).toBeGreaterThan(0);
  await account.click();
  await expect(avatar).toBeVisible();
  expect(await artwork()).toEqual(assigned);
  await page.getByRole("menuitem", { name: "Log out" }).click();
  await expect(avatar).toHaveCount(0);
  await expect(navbarAvatar).toHaveCount(0);
  await page.getByRole("link", { name: "Log in" }).click();
  await page.route("**/api/auth/login", route => route.fulfill({ status: 401 }));
  await page.getByLabel("Email address").fill(user.email);
  await page.getByLabel("Password", { exact: true }).fill(credentials.password);
  await page.getByRole("button", { name: "Log in" }).click();
  await expect(page.locator("form").getByRole("alert")).toContainText("Email or password is incorrect");
  await page.route("**/api/auth/login", route => {
    expect(route.request().postDataJSON()).toEqual(credentials);
    return route.fulfill({ json: session });
  });
  await page.route("**/api/auth/me", route => {
    expect(route.request().headers().authorization).toBe("Bearer " + session.token);
    return route.fulfill({ status: 401 });
  });
  await page.route("**/api/auth/refresh", route => route.fulfill({ status: 401 }));
  await page.getByRole("button", { name: "Log in" }).click();
  await expect(page).toHaveURL("/");
  await expect(page.getByText(user.name)).toBeVisible();
  await expect(navbarAvatar).toBeVisible();
  expect(await artwork(navbarAvatar)).toEqual(assigned);
  await account.click();
  await expect(avatar).toBeVisible();
  expect(await artwork()).toEqual(assigned);
  await page.keyboard.press("Escape");
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect(page.getByRole("link", { name: "Log in" })).toBeVisible();
});

test("signup confirmation message and email redirect auto-sign-in", async ({ page }) => {
  const user = { id: "confirm-1", email: "newfan@example.com", name: "New Fan", role: "fan" };
  await mockMatches(page);
  await page.route("**/api/teams", route => route.fulfill({ json: [] }));
  await page.route("**/api/auth/signup", route =>
    route.fulfill({ status: 403, json: { detail: "Confirm your email before signing in" } }));
  await page.goto("/signup");
  await page.getByLabel("Name", { exact: true }).fill(user.name);
  await page.getByLabel("Email address").fill(user.email);
  await page.getByLabel("Password", { exact: true }).fill("strong-pass-123");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("heading", { name: "Check your inbox" })).toBeVisible();
  await expect(page.getByRole("status")).toContainText(`Confirmation mail has been sent to ${user.email}`);

  await page.route("**/api/auth/confirm-session", route => {
    expect(route.request().headers().authorization).toBe("Bearer email-access");
    expect(route.request().postDataJSON()).toEqual({ refresh_token: "email-refresh", expires_in: 3600 });
    return route.fulfill({ json: { token: "fresh-token", user } });
  });
  await page.goto("/#access_token=email-access&refresh_token=email-refresh&expires_in=3600&type=signup");
  await expect(page.getByRole("status")).toContainText(`Email confirmed! You’re now signed in as ${user.name}.`);
  await expect(page.getByRole("button", { name: user.name })).toBeVisible();
  expect(await page.evaluate(() => window.location.hash)).toBe("");
});

test("login recovery link opens the Supabase reset flow", async ({ page }) => {
  await page.route("**/api/auth/forgot-password", route => {
    expect(route.request().postDataJSON()).toEqual({ email: "fan@example.com" });
    return route.fulfill({ json: { status: "ok" } });
  });
  await page.route("**/api/auth/reset-password", route => {
    expect(route.request().headers().authorization).toBe("Bearer reset-test");
    expect(route.request().postDataJSON()).toEqual({ password: "mock-password" });
    return route.fulfill({ json: { status: "ok" } });
  });
  await page.goto("/login");
  const recovery = page.getByRole("link", { name: "Forgot password?" });
  await expect(recovery).toBeVisible();
  expect(await page.evaluate(() => {
    const input = document.querySelector("#password")!.getBoundingClientRect();
    const link = document.querySelector('a[href="/forgot-password"]')!.getBoundingClientRect();
    return link.top >= input.bottom && Math.abs(link.right - input.right) < 1;
  })).toBe(true);
  await recovery.click();
  await expect(page.getByRole("heading", { name: "Forgot password?" })).toBeVisible();
  await page.getByLabel("Email address").fill("fan@example.com");
  await page.getByRole("button", { name: "Send reset link" }).click();
  await expect(page.getByText("Check your inbox")).toBeVisible();
  await page.goto("/reset-password#access_token=reset-test&type=recovery");
  await expect(page).toHaveURL("/reset-password");
  await page.getByLabel("New password").fill("mock-password");
  await page.getByLabel("Confirm password").fill("mock-password");
  await page.getByRole("button", { name: "Update password" }).click();
  await expect(page.getByText("Password updated")).toBeVisible();
});

test("account pages share the stadium layout and remember only the opted-in email", async ({ page }) => {
  await mockMatches(page);
  const email = "fan@example.com";
  await page.route("**/api/auth/login", route => route.fulfill({ json: {
    user: { id: "test", name: "Fan", email, role: "fan" }, token: "private-session",
  } }));
  await page.goto("/login");
  await expect(page.getByRole("navigation")).toHaveCount(0);
  const panel = page.locator('[data-testid="auth-panel"]');
  await expect(panel.locator('[data-testid="stadium"] img')).toHaveJSProperty("complete", true);
  await expect(panel.locator("form")).toBeVisible();
  const layout = await page.evaluate(() => {
    const container = document.querySelector('[data-testid="auth-panel"]')!;
    const rect = container.getBoundingClientRect();
    const style = getComputedStyle(container);
    return {
      inset: rect.left > 0 && rect.top > 0 && rect.right < innerWidth,
      centered: Math.abs(rect.left - (innerWidth - rect.right)) < 1 &&
        Math.abs(rect.top - (document.body.scrollHeight - rect.bottom)) < 1,
      rounded: parseFloat(style.borderTopLeftRadius) > 0 && style.overflow === "hidden",
    };
  });
  expect(layout).toEqual({ inset: true, centered: true, rounded: true });
  const geometry = () => page.evaluate(() =>
    ['[data-testid="auth-panel"]', '[data-testid="stadium"]', 'form button[type="submit"]'].map(selector => {
      const { top, height } = document.querySelector(selector)!.getBoundingClientRect();
      return [Math.round(top), Math.round(height)];
    }),
  );
  const loginGeometry = await geometry();
  await page.getByRole("link", { name: "Create an account" }).click();
  await expect(page.getByLabel("Name", { exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Forgot password?" })).toHaveCount(0);
  expect(await geometry()).toEqual(loginGeometry);
  await page.getByRole("link", { name: "Log in" }).click();
  await expect(page.getByRole("heading", { name: "Welcome back" })).toBeVisible();
  expect(await geometry()).toEqual(loginGeometry);
  await page.getByLabel("Email address").fill(email);
  const password = page.getByLabel("Password", { exact: true });
  await password.fill("test-password");
  await page.getByRole("button", { name: "Show password" }).click();
  await expect(password).toHaveAttribute("type", "text");
  await page.getByRole("button", { name: "Hide password" }).click();
  await expect(password).toHaveAttribute("type", "password");
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Log in" }).click();
  await expect(page).toHaveURL("/");
  expect(await page.evaluate(() => Object.values(localStorage))).toEqual([email]);
  await page.goto("/login");
  await expect(page.getByLabel("Email address")).toHaveValue(email);
  await expect(password).toHaveValue("");
  await page.getByRole("checkbox").uncheck();
  await page.reload();
  await expect(page.getByLabel("Email address")).toHaveValue("");
});
