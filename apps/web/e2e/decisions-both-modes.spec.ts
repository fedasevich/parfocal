import { expect, type Page, test } from "./a11y.ts";

const p07 = "00000000-0000-4000-8003-000000000007";
const rt14 = "00000000-0000-4000-8007-000000000014";
const a1 = "00000000-0000-4000-8005-000000000001";

test.use({ viewport: { width: 1280, height: 800 } });
test.describe.configure({ timeout: 90_000 });

const panel = (page: Page) => page.getByTestId("stage-review-objects");
const row = (page: Page, object: string) =>
  panel(page).locator("[data-list-item]").filter({ hasText: object }).first();
const ring = (page: Page) => page.getByTestId("decision-ring");

async function openReview(page: Page) {
  await page.goto(`/projects/${p07}/slides/${a1}?task=${rt14}&mode=review`);
  await expect(panel(page)).toHaveAttribute("data-ready", "true", { timeout: 25_000 });
  await expect(row(page, "T5")).toContainText("open");
  await expect(ring(page)).toHaveAttribute("aria-label", /3 disagree/);
}

async function select(page: Page, object: string) {
  await row(page, object).click();
  await expect(panel(page)).toHaveAttribute("data-current", object);
}

test("K, X and U decide the selected object in the full viewer and the list shows each", async ({
  page,
}) => {
  await openReview(page);
  await select(page, "T5");
  await page.keyboard.press("x");
  await expect(row(page, "T5")).toContainText("disagree");
  await select(page, "T4");
  await page.keyboard.press("k");
  await expect(row(page, "T4")).toContainText("agree");
  await select(page, "T3");
  await page.keyboard.press("u");
  await expect(row(page, "T3")).toContainText("not sure");
});

test("the object and its decision stay when the mode changes, and both modes count one review", async ({
  page,
}) => {
  await openReview(page);
  await select(page, "T5");
  await page.keyboard.press("x");
  await expect(row(page, "T5")).toContainText("disagree");
  await expect(ring(page)).toHaveAttribute("aria-label", /4 disagree/);

  await page.getByRole("radio", { name: "Guided" }).click();
  await expect(page).toHaveURL(/mode=guided/);
  await expect(panel(page)).toHaveAttribute("data-current", "T5");
  await expect(page.getByTestId("decision-row")).toHaveAttribute("data-decision", "disagree");
  await expect(ring(page)).toHaveAttribute("aria-label", /4 disagree/);
  await page.keyboard.press("j");
  await expect(panel(page)).not.toHaveAttribute("data-current", "T5");
  const next = (await panel(page).getAttribute("data-current")) ?? "";

  await page.getByRole("radio", { name: "Review" }).click();
  await expect(page).toHaveURL(/mode=review/);
  await expect(panel(page)).toHaveAttribute("data-current", next);
  await expect(row(page, "T5")).toContainText("disagree");
});

test("a decision changed in one mode is the changed one in the other", async ({ page }) => {
  await openReview(page);
  await select(page, "T5");
  await page.keyboard.press("x");
  await expect(row(page, "T5")).toContainText("disagree");
  await page.keyboard.press("u");
  await expect(row(page, "T5")).toContainText("not sure");
  await expect(ring(page)).toHaveAttribute("aria-label", /3 disagree/);
  await page.getByRole("radio", { name: "Guided" }).click();
  await expect(panel(page)).toHaveAttribute("data-current", "T5");
  await expect(page.getByTestId("decision-row")).toHaveAttribute("data-decision", "unsure");
});
