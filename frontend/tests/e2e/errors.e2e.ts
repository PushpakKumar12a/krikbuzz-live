import { expect, test } from "@playwright/test";

test("renders custom cricket-themed 404 page with illustration", async ({ page }) => {
  const response = await page.goto("/this-page-does-not-exist");
  expect(response?.status()).toBe(404);
  await expect(page.getByText("404", { exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
  const img = page.getByRole("img", { name: "Cricket ball soaring past the boundary rope" });
  await expect(img).toBeVisible();
  expect(await img.evaluate(el => (el as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
  await expect(page.getByRole("main").getByRole("link", { name: "Home", exact: true })).toHaveAttribute("href", "/");
  await expect(page.getByRole("main").getByRole("link", { name: "Browse matches" })).toHaveAttribute("href", "/matches");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("serves 500 cricket illustration asset", async ({ request }) => {
  const res = await request.get("/error-500.jpg");
  expect(res.status()).toBe(200);
  expect(res.headers()["content-type"]).toContain("image/jpeg");
});
