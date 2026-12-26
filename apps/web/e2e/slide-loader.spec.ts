import { readFileSync } from "node:fs";
import type { Page } from "./a11y.ts";
import { expect, test } from "./telemetry-capture.ts";

const p07 = "00000000-0000-4000-8003-000000000007";

const budgets = JSON.parse(
  readFileSync(new URL("../../../perf-budgets.json", import.meta.url), "utf8"),
) as { budgets: { id: string; limit: number }[] };

const fittedLimitMs = budgets.budgets.find((entry) => entry.id === "viewer.fitted-ms")?.limit ?? 0;

async function expectFitted(page: Page) {
  const stage = page.getByTestId("slide-stage");
  await expect(stage).toHaveAttribute("data-state", "ready", { timeout: 15_000 });
  const fittedMs = Number(await stage.getAttribute("data-fitted-ms"));
  expect(fittedMs).toBeGreaterThan(0);
  expect(fittedMs).toBeLessThanOrEqual(fittedLimitMs);
  await expect(stage.locator("canvas")).toHaveCount(1);
}

test("a slide row outside any folder opens the slide fitted without a folder fact", async ({
  page,
}) => {
  await page.goto(`/projects/${p07}?tab=slides`);
  await page.getByTestId("slide-row").filter({ hasText: "tumor_044" }).click();
  await expect(page).toHaveURL(/\/projects\/[0-9a-f-]+\/slides\/[0-9a-f-]+$/);
  await expectFitted(page);
  const header = page.getByTestId("slide-header");
  await expect(header).toContainText("tumor_044");
  await expect(header).toContainText("result set");
  await expect(header).not.toContainText("Folder");
});

test("a slide row inside a folder opens the slide fitted with its folder loaded", async ({
  page,
}) => {
  await page.goto(`/projects/${p07}?tab=slides`);
  await page
    .getByTestId("slide-row")
    .filter({ hasText: "A1 · H&E" })
    .first()
    .getByTestId("slide-link")
    .click();
  await expect(page).toHaveURL(/\/projects\/[0-9a-f-]+\/slides\/[0-9a-f-]+$/);
  await expectFitted(page);
  const header = page.getByTestId("slide-header");
  await expect(header).toContainText("Folder S26-04812");
  await expect(header).toContainText("A1");
  await expect(header).toContainText("result set");
  await expect(page).toHaveTitle(/S26-04812/);
});

test("the Open button of a slide in My work opens the slide fitted", async ({ page }) => {
  await page.goto("/my-work?tab=all");
  await page.getByRole("row", { name: /tumor_044/ }).click();
  await page
    .getByRole("complementary", { name: "Preview of tumor_044" })
    .getByRole("button", { name: /^Open(?! in the full)/ })
    .click();
  await expect(page).toHaveURL(/\/projects\/[0-9a-f-]+\/slides\/[0-9a-f-]+(\?|$)/);
  await expectFitted(page);
  await expect(page.getByTestId("slide-header")).toContainText("tumor_044");
});
