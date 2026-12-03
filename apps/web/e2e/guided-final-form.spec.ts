import { expect, type Locator, type Page, test } from "./a11y.ts";

test.use({ viewport: { width: 1440, height: 900 } });
test.describe.configure({ timeout: 150_000 });

const p07 = "00000000-0000-4000-8003-000000000007";
const rt14 = "00000000-0000-4000-8007-000000000014";
const a1 = "00000000-0000-4000-8005-000000000001";

const question = "Is the AI result acceptable for this slide?";
const rating = (scope: Page | Locator) =>
  scope.getByRole("radiogroup", { name: question }).getByRole("radio", { name: "4" });

const objects = (page: Page) => page.getByTestId("stage-review-objects");
const readyCard = (page: Page) => page.getByTestId("guided-ready-card");
const back = (page: Page) => page.getByTestId("stage-opinion-back");
const submitDialog = (page: Page) => page.getByTestId("submit-dialog");

async function openStage(page: Page) {
  await page.goto(`/projects/${p07}/slides/${a1}?task=${rt14}&mode=guided`);
  await expect(objects(page)).toHaveAttribute("data-ready", "true", { timeout: 25_000 });
  await page.getByRole("button", { name: "Got it, start" }).click();
  await page.evaluate(() => {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  });
}

async function agreeUntilReady(page: Page) {
  for (let step = 0; step < 120; step += 1) {
    if (await readyCard(page).isVisible()) return;
    await page.keyboard.press("k");
  }
  await expect(readyCard(page)).toBeVisible();
}

test("the deployed guided review opens the ready card as soon as the last object is decided", async ({
  page,
}) => {
  await openStage(page);
  await agreeUntilReady(page);
  await expect(readyCard(page)).toBeVisible();
  await expect(back(page).getByRole("group", { name: "Objects" })).toBeVisible();
  await expect(
    back(page).locator('[aria-label="Objects"] button[title$="not answered yet"]'),
  ).toHaveCount(0);
});

test("the ready card opens the Submit dialog, goes back to an object and keeps its answers", async ({
  page,
}) => {
  await openStage(page);
  await agreeUntilReady(page);
  await readyCard(page).getByTestId("guided-ready-submit").click();
  await expect(submitDialog(page)).toBeVisible();
  await rating(submitDialog(page)).click();
  await expect(rating(submitDialog(page))).toBeChecked();
  await page.keyboard.press("Escape");
  await expect(submitDialog(page)).toHaveCount(0);

  const backButton = back(page).getByRole("button", { name: /^Back to / });
  const last = ((await backButton.innerText()).match(/Back to (\S+)/) ?? [])[1] ?? "";
  expect(last).not.toBe("");
  await backButton.click();
  await expect(readyCard(page)).toHaveCount(0);
  await expect(objects(page)).toHaveAttribute("data-current", last);

  await page.keyboard.press("u");
  await expect(readyCard(page)).toBeVisible();
  await readyCard(page).getByTestId("guided-ready-submit").click();
  await expect(submitDialog(page)).toBeVisible();
  await expect(rating(submitDialog(page))).toBeChecked();
});

test("J and Shift+J leave the ready card and the last J comes back to it", async ({ page }) => {
  await openStage(page);
  await agreeUntilReady(page);
  const last = (await objects(page).getAttribute("data-current")) ?? "";
  await page.keyboard.press("Shift+j");
  await expect(readyCard(page)).toHaveCount(0);
  await expect(objects(page)).toHaveAttribute("data-current", last);
  await page.keyboard.press("Shift+j");
  await expect(objects(page)).not.toHaveAttribute("data-current", last);
  await page.keyboard.press("j");
  await expect(objects(page)).toHaveAttribute("data-current", last);
  await page.keyboard.press("j");
  await expect(readyCard(page)).toBeVisible();
});

test("a dot on the ready card jumps to any object", async ({ page }) => {
  await openStage(page);
  await agreeUntilReady(page);
  await back(page)
    .getByRole("group", { name: "Objects" })
    .getByRole("button", { name: "T1" })
    .click();
  await expect(readyCard(page)).toHaveCount(0);
  await expect(objects(page)).toHaveAttribute("data-current", "T1");
});

const review = (page: Page) => page.getByRole("tabpanel");
const done = (page: Page) => page.getByTestId("guided-ready-card");

async function openScene(page: Page, moveOn: boolean) {
  await page.goto(`/tasks/${rt14}/guided?slide=${a1}&scene=region`);
  await expect(page.getByText("The AI says T5 is tumor, 52% sure.")).toBeVisible();
  if (moveOn) return;
  await page.getByRole("tab", { name: "Display" }).click();
  await review(page)
    .getByRole("switch", { name: /Move on by itself/ })
    .click();
  await page.getByRole("tab", { name: "Review" }).click();
}

async function decideAll(page: Page, moveOn: boolean) {
  for (let step = 0; step < 80; step += 1) {
    if (await done(page).isVisible()) return;
    await page.keyboard.press("k");
    if (moveOn) continue;
    const shown = await done(page)
      .waitFor({ timeout: 300 })
      .then(() => true)
      .catch(() => false);
    if (shown) return;
    await page.keyboard.press("j");
  }
}

for (const moveOn of [true, false]) {
  test(`the guided scene opens the ready card at once and returns to it with move on ${moveOn ? "on" : "off"}`, async ({
    page,
  }) => {
    await openScene(page, moveOn);
    await decideAll(page, moveOn);
    await expect(done(page)).toBeVisible();
    await done(page).getByTestId("guided-ready-submit").click();
    await expect(submitDialog(page)).toBeVisible();
    await rating(submitDialog(page)).click();
    await expect(rating(submitDialog(page))).toBeChecked();
    await page.keyboard.press("Escape");
    await expect(submitDialog(page)).toHaveCount(0);

    const backButton = page
      .getByTestId("guided-form-back")
      .getByRole("button", { name: /^Back to / });
    const last = ((await backButton.innerText()).match(/Back to (\S+)/) ?? [])[1] ?? "";
    await backButton.click();
    await expect(done(page)).toHaveCount(0);
    await expect(page.getByRole("button", { name: `Back to ${last}` })).toBeVisible();

    await page.keyboard.press("u");
    await expect(done(page)).toBeVisible();
    await done(page).getByTestId("guided-ready-submit").click();
    await expect(rating(submitDialog(page))).toBeChecked();
    await page.keyboard.press("Escape");
    await expect(submitDialog(page)).toHaveCount(0);

    await page.keyboard.press("Shift+j");
    await expect(done(page)).toHaveCount(0);
  });
}
