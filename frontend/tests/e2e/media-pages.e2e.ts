import { expect, test } from "@playwright/test";

test("dedicated videos and news pages render, filter by format and avoid overflow", async ({ page }) => {
  await page.route("**/api/matches", route => route.fulfill({ json: [
    { id: "demo", home_team: "Mumbai Breakers", away_team: "Bengaluru Blaze", status: "live", overs_limit: 20, last_seq: 0 },
  ] }));
  await page.route("**/api/teams", route => route.fulfill({ json: [
    { code: "MBR", name: "Mumbai Breakers", players: ["Kabir Rao"] },
  ] }));

  await page.goto("/videos");
  await expect(page.getByRole("heading", { name: "Cricket Videos" })).toBeVisible();
  await expect(page.locator("article")).toHaveCount(4);
  await page.getByRole("group", { name: "Filter videos by format" }).getByRole("button", { name: "T20" }).click();
  await expect(page.locator("article")).toHaveCount(2);
  await expect(page.getByRole("link", { name: /Watch highlights/ }).first()).toHaveAttribute("rel", "noopener noreferrer");
  expect(await page.evaluate(() => document.body.scrollWidth <= innerWidth)).toBe(true);

  if (page.viewportSize()!.width < 768) {
    await page.getByRole("navigation", { name: "Mobile" }).getByRole("link", { name: "News" }).click();
  } else {
    await page.goto("/news");
  }
  await expect(page).toHaveURL("/news");
  await expect(page.getByRole("heading", { name: "Cricket News & Reports" })).toBeVisible();
  await expect(page.locator("article")).toHaveCount(4);
  await page.getByRole("group", { name: "Filter reports by format" }).getByRole("button", { name: "ODI" }).click();
  await expect(page.locator("article")).toHaveCount(2);
  await expect(page.getByText("Kabir Rao")).toBeVisible();
  await expect(page.getByRole("link", { name: /Open match centre/ })).toHaveAttribute("href", "/matches/demo");
  expect(await page.evaluate(() => document.body.scrollWidth <= innerWidth)).toBe(true);
});
