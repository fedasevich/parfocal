import { expect, type Page, test } from "./a11y.ts";
import { openLiveReview, submitLiveReview } from "./live-review.ts";

const p07 = "00000000-0000-4000-8003-000000000007";
const rt14 = "00000000-0000-4000-8007-000000000014";
const a1 = "00000000-0000-4000-8005-000000000001";

test.use({ viewport: { width: 1280, height: 900 } });
test.describe.configure({ timeout: 120_000 });

const panel = (page: Page) => page.getByTestId("stage-review-objects");
const answers = (page: Page) =>
  page.getByTestId("inspector-objects-foot").getByRole("group", { name: /^Your answer on / });
const readyCard = (page: Page) => page.getByTestId("guided-ready-card");
const toastSelector = '[data-slot="undo-toast-host"] [data-slot="toast"]';
const toast = (page: Page) => page.locator(toastSelector);
const dot = (page: Page, object: string) =>
  panel(page)
    .getByRole("group", { name: "Objects" })
    .getByRole("button", { name: object, exact: true });

async function openGuided(page: Page) {
  await page.goto(`/projects/${p07}/slides/${a1}?task=${rt14}&mode=guided`);
  await expect(panel(page)).toHaveAttribute("data-ready", "true", { timeout: 25_000 });
  await page.getByRole("button", { name: "Got it, start" }).click();
  await expect(panel(page)).toHaveAttribute("data-current", "T5");
}

test("a submitted slide stays locked until the reviewer reopens it, and can be submitted again", async ({
  page,
}) => {
  await openLiveReview(page);
  await submitLiveReview(page);
  const card = page.getByRole("dialog", { name: /submitted/ });
  await expect(card).toContainText("Your review can be changed until sign-off.");
  await card.getByRole("button", { name: /See where we differ/ }).click();
  await expect(card).toHaveCount(0);

  const notice = page.getByTestId("submitted-notice");
  await expect(notice).toContainText("You submitted this slide.");
  await expect(page.getByTestId("top-submit")).toBeDisabled();
  await expect(answers(page)).toHaveCount(0);

  await notice.getByRole("button", { name: "Reopen my review" }).click();
  await expect(notice).toHaveCount(0);
  await expect(page.getByTestId("top-submit")).toBeEnabled();
  await page.getByTestId("top-submit").click();
  await page.getByTestId("submit-dialog").getByTestId("dialog-submit").click();
  await expect(card).toBeVisible();
  const opened = page.url();
  await card.getByRole("button", { name: /^(Open slide \d+|Back to My work)/ }).click();
  await expect(page).not.toHaveURL(opened);
  await expect(card).toHaveCount(0);
});

test("a slide is answered with the mouse alone, the dots show each answer, Undo opens the last object again and open threads do not stop Submit", async ({
  page,
}) => {
  await openGuided(page);
  await expect(dot(page, "T1").locator('[data-icon-name="check"]')).toHaveCount(1);
  await expect(dot(page, "T2").locator('[data-icon-name="close"]')).toHaveCount(1);
  await expect(dot(page, "T4")).toHaveText("?");
  await expect(dot(page, "T5")).toHaveText("");
  await expect(dot(page, "T5").locator("svg")).toHaveCount(0);
  await expect(dot(page, "T5")).toHaveAttribute("aria-current", "true");

  const unsure = answers(page).getByRole("button", { name: /Not sure|Can't tell/ });
  await unsure.click();
  await expect(panel(page)).not.toHaveAttribute("data-current", "T5");
  await expect(dot(page, "T5")).toHaveText("?");

  let last = "";
  for (let step = 0; step < 60 && !(await readyCard(page).isVisible()); step += 1) {
    last = (await panel(page).getAttribute("data-current")) ?? "";
    await answers(page).getByRole("button").first().click();
    await expect
      .poll(async () => {
        const ready = await readyCard(page).isVisible();
        return ready ? "ready" : panel(page).getAttribute("data-current");
      })
      .not.toBe(last);
  }
  await expect(readyCard(page)).toBeVisible();
  await toast(page).getByRole("button", { name: "Undo" }).click();
  await expect(readyCard(page)).toHaveCount(0);
  await expect(panel(page)).toHaveAttribute("data-current", last);
  await answers(page).getByRole("button").first().click();
  await expect(readyCard(page)).toBeVisible();

  await readyCard(page).getByTestId("guided-ready-submit").click();
  const dialog = page.getByTestId("submit-dialog");
  await expect(dialog.locator('[data-slot="submit-warning"]')).toContainText(
    "3 open threads on this slide. You can still submit.",
  );
  await dialog.getByTestId("dialog-submit").click();
  const card = page.getByRole("dialog", { name: /submitted/ });
  await expect(card).toContainText("You and Simona Marková agree on 51 of 55 objects.");
  await card.getByRole("button", { name: "Take a break" }).click();
  await expect(page).toHaveURL(/\/my-work/);
});

test("a slide with no open threads shows no submit warning", async ({ page }) => {
  await openLiveReview(page);
  for (let step = 0; step < 3; step += 1) await page.keyboard.press("k");
  await readyCard(page).getByTestId("guided-ready-submit").click();
  const dialog = page.getByTestId("submit-dialog");
  await expect(dialog.getByTestId("dialog-submit")).toBeVisible();
  await expect(dialog.locator('[data-slot="submit-warning"]')).toHaveCount(0);
});

test("every answer button is in view at 1280 by 720 with About this task open", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await openGuided(page);
  const buttons = answers(page).getByRole("button");
  const allInView = async () => {
    await expect(buttons.first()).toBeVisible();
    for (const button of await buttons.all()) await expect(button).toBeInViewport({ ratio: 0.99 });
  };
  await allInView();

  await page.reload();
  await expect(panel(page)).toHaveAttribute("data-ready", "true", { timeout: 25_000 });
  const about = page.getByRole("button", { name: "About this task" });
  if ((await about.getAttribute("aria-expanded")) !== "true") await about.click();
  await expect(about).toHaveAttribute("aria-expanded", "true");
  await expect(about).toBeInViewport({ ratio: 1 });
  await allInView();
});

async function timeOnScreen(page: Page, selector: string) {
  await page.evaluate((wanted) => {
    const seen = { from: 0, to: 0 };
    Object.assign(window, { seen });
    new MutationObserver(() => {
      const there = document.querySelector(wanted) !== null;
      if (there && seen.from === 0) seen.from = performance.now();
      if (!there && seen.from > 0 && seen.to === 0) seen.to = performance.now();
    }).observe(document.body, { childList: true, subtree: true });
  }, selector);
  return () =>
    page.evaluate(() => {
      const { seen } = window as unknown as { seen: { from: number; to: number } };
      return seen.to - seen.from;
    });
}

test("the notice of an answer goes after 4 seconds and the answer stays", async ({ page }) => {
  await openGuided(page);
  const shownFor = await timeOnScreen(page, toastSelector);
  await answers(page).getByRole("button").first().click();
  await expect(toast(page)).toContainText("T5");
  await expect(toast(page)).toHaveCount(0, { timeout: 8_000 });
  expect(await shownFor()).toBeGreaterThan(3_900);
  await expect(dot(page, "T5").locator('[data-icon-name="check"]')).toHaveCount(1);
});
