import { readFile } from "node:fs/promises";
import { expect, test } from "./a11y.ts";

test("AI runs filter by project and GPU, open a launch in place and in the drawer, and export", async ({
  page,
}) => {
  await page.goto("/ai-runs");
  await expect(page.getByRole("heading", { name: "AI runs" })).toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole("link", { name: "AI runs" })).toBeVisible();
  const rows = page.getByTestId("ai-run-row");
  await expect(rows).toHaveCount(7);
  await expect(page.getByTestId("ai-runs-totals")).toContainText(
    "only from the projects you can see",
  );

  await page.getByRole("button", { name: "View", exact: true }).click();
  const cost = page.getByRole("menuitemcheckbox", { name: /Cost/ });
  await expect(cost).toHaveAttribute("aria-checked", "false");
  await expect(page.getByRole("columnheader", { name: "Cost" })).toHaveCount(0);
  await cost.click();
  await expect(page.getByRole("columnheader", { name: "Cost" })).toHaveCount(1);
  await page.keyboard.press("Escape");

  await page.getByRole("button", { name: /^Project/ }).click();
  await page.getByRole("option", { name: "Lymph nodes 2026" }).click();
  await expect(rows).toHaveCount(3);

  await page.getByRole("button", { name: "More filters" }).click();
  await page.getByRole("button", { name: /^GPU/ }).click();
  await page.getByRole("option", { name: "L40S" }).click();
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText("Colon cell typer · 6 slides");
  await expect(rows.first()).toContainText("1 slide failed");

  await page.getByRole("button", { name: "Show 6 slides" }).click();
  const slides = page.getByTestId("ai-run-slide");
  await expect(slides).toHaveCount(5);
  await expect(slides.nth(3)).toContainText("Slide 4 of 6");
  await expect(slides.first()).toContainText("Out of GPU memory");
  await page.getByRole("button", { name: "Show 1 more slides" }).click();
  await expect(slides).toHaveCount(6);

  await page.getByRole("button", { name: "Colon cell typer · 6 slides" }).click();
  const drawer = page.getByTestId("ai-run-drawer");
  await expect(drawer).toBeVisible();
  await expect(drawer).toContainText("5 done, 1 failed");
  await expect(drawer.getByTestId("ai-run-drawer-slide")).toHaveCount(6);
  await expect(drawer.getByRole("button", { name: "Retry the failed slide" })).toBeVisible();
  await expect(drawer).toContainText("Used by");
  await drawer.getByRole("button", { name: "Close" }).click();
  await expect(drawer).toBeHidden();

  const saved = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export CSV" }).click();
  const download = await saved;
  expect(download.suggestedFilename()).toBe("ai-runs.csv");
  const text = await readFile((await download.path()) ?? "", "utf8");
  expect(text).toContain("Colon cell typer");
  expect(text).not.toContain("Kather");
});

test("AI runs show an empty state when nothing matches and clear the filters", async ({ page }) => {
  await page.goto("/ai-runs");
  const rows = page.getByTestId("ai-run-row");
  await expect(rows).toHaveCount(7, { timeout: 20_000 });
  await page.getByRole("searchbox", { name: "Find a run or slide" }).fill("no such run anywhere");
  await expect(page.getByTestId("ai-runs-no-match")).toContainText(
    "No AI runs match these filters",
  );
  await expect(rows).toHaveCount(0);
  await page.getByTestId("ai-runs-no-match").getByRole("button", { name: "Clear filters" }).click();
  await expect(rows).toHaveCount(7);
  await expect(page.getByRole("searchbox", { name: "Find a run or slide" })).toHaveValue("");
});
