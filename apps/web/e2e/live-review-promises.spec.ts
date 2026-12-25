import { expect, type Page, test } from "./a11y.ts";

const p07 = "00000000-0000-4000-8003-000000000007";
const rt14 = "00000000-0000-4000-8007-000000000014";
const a1 = "00000000-0000-4000-8005-000000000001";

test.use({ viewport: { width: 1440, height: 900 } });
test.describe.configure({ timeout: 90_000 });

const panel = (page: Page) => page.getByTestId("stage-review-objects");

async function open(page: Page, mode: "guided" | "cells", object?: string) {
  const at = object === undefined ? "" : `&object=${object}`;
  await page.goto(`/projects/${p07}/slides/${a1}?task=${rt14}&mode=${mode}${at}`);
  await expect(panel(page)).toHaveAttribute("data-ready", "true", { timeout: 25_000 });
}

test("the mark on a cell that may not be a nucleus disagrees with it as not a cell, and Undo takes it back", async ({
  page,
}) => {
  await open(page, "cells");
  const mark = page.getByRole("button", { name: "T5·C531 may not be a nucleus, disagree" });
  await expect(mark).toBeVisible();
  const saved = page.waitForRequest((request) => {
    if (request.method() !== "PUT") return false;
    if (!decodeURIComponent(request.url()).endsWith("/T5·C531")) return false;
    const { value, reasons } = request.postDataJSON() as { value: string; reasons: string[] };
    return value === "disagree" && reasons.join() === "not_a_cell";
  });
  await mark.click();
  await saved;
  await expect(mark).toHaveCount(0);
  const toast = page.locator('[data-slot="undo-toast-host"] [data-slot="toast"]');
  await expect(toast).toContainText("not a nucleus, counts as disagree");
  await toast.getByRole("button", { name: "Undo" }).click();
  await expect(mark).toBeVisible();
});

test("Move on by itself decides whether an answer in guided review opens the next object", async ({
  page,
}) => {
  await open(page, "guided", "T5");
  await page.getByRole("tab", { name: "Display" }).click();
  await page.getByRole("switch", { name: /Move on by itself/ }).click();
  await page.getByRole("tab", { name: /Objects|Review/ }).click();
  await expect(panel(page)).toHaveAttribute("data-current", "T5");
  await page.keyboard.press("k");
  await expect(page.getByTestId("decision-row")).toHaveAttribute("data-decision", "agree");
  await expect(panel(page)).toHaveAttribute("data-current", "T5");
  await page.getByRole("tab", { name: "Display" }).click();
  await page.getByRole("switch", { name: /Move on by itself/ }).click();
  await page.getByRole("tab", { name: /Objects|Review/ }).click();
  await page.keyboard.press("u");
  await expect(panel(page)).not.toHaveAttribute("data-current", "T5");
});
