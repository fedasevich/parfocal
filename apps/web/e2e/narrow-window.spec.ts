import { expect, test } from "./a11y.ts";

const p07 = "00000000-0000-4000-8003-000000000007";

test("a narrow window gives the page its full width and opens the sidebar over it", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto(`/projects/${p07}?tab=slides`);
  const content = page.getByRole("region", { name: "Page content" });
  const sidebar = page.getByRole("navigation", { name: "Main" });
  const show = page.getByRole("button", { name: "Show the sidebar" });
  await expect(page.getByTestId("slide-row").first()).toBeVisible();
  await expect(sidebar).toHaveCount(0);
  expect((await content.boundingBox())?.width).toBe(390);

  await show.click();
  await expect(sidebar).toBeVisible();
  expect((await content.boundingBox())?.width).toBe(390);
  await page.keyboard.press("Escape");
  await expect(sidebar).toHaveCount(0);

  await show.click();
  await sidebar.getByRole("link", { name: "Team" }).click();
  await expect(page).toHaveURL(/\/team$/);
  await expect(sidebar).toHaveCount(0);
  const bar = page.locator('[data-slot="top-bar"]');
  expect(await bar.evaluate((node) => node.scrollWidth - node.clientWidth)).toBeLessThanOrEqual(1);
});

test("a window that grows wide again shows the sidebar beside the page", async ({ page }) => {
  await page.setViewportSize({ width: 700, height: 800 });
  await page.goto("/team");
  const sidebar = page.getByRole("navigation", { name: "Main" });
  await expect(page.getByRole("button", { name: "Show the sidebar" })).toBeVisible();
  await expect(sidebar).toHaveCount(0);
  await page.setViewportSize({ width: 1200, height: 800 });
  await expect(sidebar).toBeVisible();
  await expect(page.getByRole("button", { name: "Show the sidebar" })).toHaveCount(0);
});

test("the sidebar over the page closes on a link to the page that is open", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto("/team");
  const sidebar = page.getByRole("navigation", { name: "Main" });
  await page.getByRole("button", { name: "Show the sidebar" }).click();
  await sidebar.getByRole("link", { name: "Team" }).click();
  await expect(sidebar).toHaveCount(0);
});

test("the page under the open sidebar cannot take the focus", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto("/team");
  const content = page.locator('[aria-label="Page content"]');
  await expect(content).not.toHaveAttribute("inert");
  await page.getByRole("button", { name: "Show the sidebar" }).click();
  await expect(content).toHaveAttribute("inert");
  await page.keyboard.press("Escape");
  await expect(content).not.toHaveAttribute("inert");
});

test("Escape closes the menu in the top bar and leaves the sidebar open", async ({ page }) => {
  await page.setViewportSize({ width: 700, height: 800 });
  await page.goto("/team");
  const sidebar = page.getByRole("navigation", { name: "Main" });
  await page.getByRole("button", { name: "Show the sidebar" }).click();
  await expect(sidebar).toBeVisible();
  await page.locator('[data-slot="top-bar"] [aria-haspopup="menu"]').last().click();
  await expect(page.getByRole("menu")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("menu")).toHaveCount(0);
  await expect(sidebar).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(sidebar).toHaveCount(0);
});
