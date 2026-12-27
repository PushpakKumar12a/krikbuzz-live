import { expect, test } from "@playwright/test";

test("site footer renders real links, hides on auth pages and avoids overflow", async ({ page }) => {
  await page.route("**/api/matches", route => route.fulfill({ json: [] }));
  await page.route("**/api/teams", route => route.fulfill({ json: [] }));
  await page.goto("/");

  const footer = page.getByRole("contentinfo", { name: "Site footer" });
  await expect(footer).toBeVisible();
  await expect(footer.getByRole("link", { name: /Krikbuzz Live/ })).toHaveAttribute("href", "/");
  for (const heading of ["Match Centre", "Explore", "ICC & Finals"]) {
    await expect(footer.getByRole("heading", { name: heading })).toBeVisible();
  }
  await expect(footer.getByRole("link", { name: "Live Demo Match" })).toHaveAttribute("href", "/matches/demo");
  await expect(footer.getByRole("link", { name: "Schedule & Results" })).toHaveAttribute("href", "/matches");
  await expect(footer.getByRole("link", { name: "Account Settings" })).toHaveAttribute("href", "/settings");
  await expect(footer.getByRole("link", { name: /ICC Rankings/ })).toHaveAttribute("rel", "noopener noreferrer");
  await expect(footer.getByRole("link", { name: "Back to top" })).toHaveAttribute("href", "#top");
  await expect(footer.getByText(/Offline/i)).toHaveCount(0);
  expect(await page.evaluate(() => document.body.scrollWidth <= innerWidth)).toBe(true);

  await page.goto("/settings");
  await expect(page.getByRole("contentinfo")).toHaveCount(0);

  await page.goto("/login");
  await expect(page.getByRole("contentinfo")).toHaveCount(0);
});
