import { expect, test } from "@playwright/test";

test("opens settings from account menu and updates profile, email, password and preferences", async ({
  page,
}) => {
  const user = { id: "fan-1", name: "Rhea", email: "rhea@gmail.com", role: "fan" };

  await page.route("**/api/matches", route => route.fulfill({ json: [] }));
  await page.route("**/api/teams", route => route.fulfill({ json: [] }));
  await page.route("**/api/push/config", route =>
    route.fulfill({ json: { configured: false, public_key: null } }));
  await page.route("**/api/auth/login", route =>
    route.fulfill({ json: { token: "settings-token", user } }));
  await page.route("**/api/auth/me", route => route.fulfill({ json: user }));
  await page.route("**/api/auth/update-profile", route => {
    expect(route.request().headers().authorization).toBe("Bearer settings-token");
    expect(route.request().postDataJSON()).toEqual({ name: "Rhea Sharma" });
    return route.fulfill({ json: { ...user, name: "Rhea Sharma" } });
  });
  await page.route("**/api/auth/change-email", route => {
    expect(route.request().postDataJSON()).toEqual({ email: "rhea.new@gmail.com" });
    return route.fulfill({ json: { status: "ok", pending_email: "rhea.new@gmail.com" } });
  });
  await page.route("**/api/auth/reset-password", route => {
    expect(route.request().postDataJSON()).toEqual({ password: "NewStrongPassword1!" });
    return route.fulfill({ json: { status: "ok" } });
  });

  await page.goto("/login");
  await page.getByLabel("Email address").fill(user.email);
  await page.getByLabel("Password", { exact: true }).fill("OldPassword1!");
  await page.getByRole("button", { name: "Log in" }).click();
  await expect(page).toHaveURL("/");

  await page.getByRole("button", { name: /Rhea/ }).click();
  await page.getByRole("menuitem", { name: "Settings" }).click();
  await expect(page).toHaveURL("/settings");
  await expect(page.getByRole("heading", { name: "Settings" })).toBeVisible();

  await page.getByLabel("Display name").fill("Rhea Sharma");
  await page.getByRole("button", { name: "Save name" }).click();
  await expect(page.getByText("Display name updated.")).toBeVisible();
  await expect(page.getByRole("button", { name: /Rhea Sharma/ })).toBeVisible();

  await page.getByLabel("New email / Gmail").fill("rhea.new@gmail.com");
  await page.getByRole("button", { name: "Update email" }).click();
  await expect(page.getByText(/Confirmation link sent for rhea\.new@gmail\.com/)).toBeVisible();

  await page.getByLabel("New password").fill("NewStrongPassword1!");
  await page.getByLabel("Confirm password").fill("NewStrongPassword1!");
  await page.getByRole("button", { name: "Reset password" }).click();
  await expect(page.getByText("Password updated successfully.")).toBeVisible();
  await expect(page.getByRole("contentinfo")).toHaveCount(0);

  await page.getByRole("button", { name: "Dark", exact: true }).click();
  await expect(page.getByRole("button", { name: "Dark", exact: true })).toHaveAttribute("aria-pressed", "true");

  await page.getByRole("button", { name: "Clear cache" }).click();
  await expect(page.getByText("Cached offline scorecards cleared.")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
