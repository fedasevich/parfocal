import { readFile } from "node:fs/promises";
import type { Page } from "@playwright/test";
import { expect, test } from "./a11y.ts";
import { signInAs } from "./persona.ts";

const p07 = "00000000-0000-4000-8003-000000000007";

const rows = (page: Page) => page.getByTestId("ai-run-row");
const renaming = (page: Page) => page.getByRole("dialog", { name: "Rename AI run" });

const openRuns = async (page: Page, who: "DH" | "JR" = "DH") => {
  await signInAs(page, who);
  await page.goto("/ai-runs");
  await expect(rows(page).first()).toBeVisible({ timeout: 20_000 });
};

test("a run named at its start is renamed from the drawer, found by its name and still shows its model", async ({
  page,
}) => {
  await page.goto(`/projects/${p07}/run-model?scene=pick`);
  const window = page.getByRole("dialog", { name: "Run a model" });
  const field = window.getByRole("textbox", { name: /^Name/ });
  await field.fill("Pilot round 1");
  await window.getByRole("button", { name: /Run on 2 slides/ }).click();
  await expect(window).toBeHidden();

  await openRuns(page);
  const named = rows(page).filter({ hasText: "Pilot round 1" });
  await expect(named).toHaveCount(1);
  await expect(named).toContainText("PathoSAM + HoVer-NeXt v1.2");

  await named.getByRole("button", { name: "Pilot round 1", exact: true }).click();
  const drawer = page.getByTestId("ai-run-drawer");
  await expect(drawer.getByRole("heading", { name: "Pilot round 1" })).toBeVisible();
  await drawer.getByRole("button", { name: "Rename Pilot round 1" }).click();
  const name = renaming(page).getByRole("textbox", { name: /^Name/ });
  await expect(name).toHaveValue("Pilot round 1");
  await expect(renaming(page).getByRole("button", { name: /Save name/ })).toBeDisabled();
  await name.fill("Pilot round 2");
  await renaming(page)
    .getByRole("button", { name: /Save name/ })
    .click();
  await expect(renaming(page)).toBeHidden();
  await expect(drawer.getByRole("heading", { name: "Pilot round 2" })).toBeVisible();
  await expect(drawer).toContainText("PathoSAM + HoVer-NeXt v1.2");
  await drawer.getByRole("button", { name: "Close" }).click();

  await page.getByRole("searchbox", { name: "Find a run or slide" }).fill("round 2");
  await expect(rows(page)).toHaveCount(1);
  await expect(rows(page)).toContainText("Pilot round 2");
  await expect(rows(page)).toContainText("PathoSAM + HoVer-NeXt v1.2");

  const saved = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download run list" }).click();
  const text = await readFile((await (await saved).path()) ?? "", "utf8");
  expect(text.split("\n")[0]).toContain("launch_id,name,project,model");
  expect(text).toContain('"Pilot round 2"');
});

test("the menu renames a run, points to its result set and clearing brings the model back", async ({
  page,
}) => {
  await openRuns(page);
  const row = rows(page).filter({ hasText: "Colon cell typer" });
  await row.getByRole("button", { name: "More actions for Colon cell typer" }).click();
  await page.getByRole("menuitem", { name: "Rename" }).click();
  await expect(renaming(page)).toContainText("Colon cell typer v1.0");
  await expect(renaming(page)).toContainText("prints as the model on the report");
  await expect(renaming(page).getByRole("link", { name: "Rename the result set" })).toHaveAttribute(
    "href",
    /\/projects\/[0-9a-f-]+\?tab=slides&sets=/,
  );
  await renaming(page).getByRole("textbox", { name: /^Name/ }).fill("Colon atlas");
  await page.keyboard.press("Enter");
  await expect(renaming(page)).toBeHidden();
  await expect(row.getByRole("button", { name: "Colon atlas", exact: true })).toBeVisible();
  await expect(row).toContainText("Colon cell typer v1.0");

  await row.getByRole("button", { name: "More actions for Colon atlas" }).click();
  await page.getByRole("menuitem", { name: "Rename" }).click();
  await renaming(page).getByRole("textbox", { name: /^Name/ }).fill("");
  await renaming(page)
    .getByRole("button", { name: /Save name/ })
    .click();
  await expect(renaming(page)).toBeHidden();
  await expect(row.getByRole("button", { name: "Colon cell typer", exact: true })).toBeVisible();
  await expect(page.getByText("Colon atlas", { exact: true })).toHaveCount(0);
});

test("a person who may not rename a run is offered no way to", async ({ page }) => {
  await openRuns(page);
  await rows(page)
    .first()
    .getByRole("button", { name: /^More actions for/ })
    .click();
  await expect(page.getByRole("menuitem", { name: "Rename" })).toBeVisible();

  await openRuns(page, "JR");
  const row = rows(page).first();
  await row.getByRole("button", { name: /^More actions for/ }).click();
  await expect(page.getByRole("menuitem", { name: "Open details" })).toBeVisible();
  await expect(page.getByRole("menuitem", { name: "Rename" })).toHaveCount(0);
  await page.getByRole("menuitem", { name: "Open details" }).click();
  const drawer = page.getByTestId("ai-run-drawer");
  await expect(drawer).toBeVisible();
  await expect(drawer.getByRole("button", { name: /^Rename/ })).toHaveCount(0);
});

test("a run with no result to show says so with a dash", async ({ page }) => {
  await openRuns(page);
  const index = rows(page).filter({ hasText: "Similar slides index" });
  const cell = index.getByRole("cell").filter({ hasText: "No results to show" });
  await expect(cell).toHaveText("-No results to show");
});
