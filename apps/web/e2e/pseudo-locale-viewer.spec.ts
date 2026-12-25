import { expect, type Page, test } from "@playwright/test";
import { pseudoLocaleKey } from "../src/i18n/locale.ts";

test.use({ viewport: { width: 1440, height: 900 } });

test.beforeEach(async ({ page }) => {
  test.setTimeout(60_000);
  await page.addInitScript((key) => localStorage.setItem(key, "1"), pseudoLocaleKey);
});

async function openFromPrototype(
  page: Page,
  name: string | RegExp,
  options: { engine?: boolean } = {},
) {
  const probe = await page.context().newPage();
  await probe.goto("/prototype");
  const link = probe.getByRole("list", { name: "Screens" }).getByRole("link", { name }).first();
  await expect(link).toBeVisible({ timeout: 20_000 });
  const href = (await link.getAttribute("href")) ?? "";
  await probe.close();
  await page.goto(options.engine ? href.replace(/&scene=[^&]*/, "") : href);
}

test("the annotate screen shows no English in the en-XA pseudo locale", async ({ page }) => {
  await openFromPrototype(page, /^Annotate task ·/, { engine: true });
  const screen = page.getByRole("main");
  await expect(screen.getByRole("button", { name: "Select (V)" })).toBeVisible({
    timeout: 20_000,
  });
  for (const phrase of ["Submit", "Mark slide checked", "Annotate", "Layers"]) {
    await expect(screen).not.toContainText(phrase);
  }
});
