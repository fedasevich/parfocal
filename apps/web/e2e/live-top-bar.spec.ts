import { expect, type Page, test } from "./a11y.ts";

const p07 = "00000000-0000-4000-8003-000000000007";
const a1 = "00000000-0000-4000-8005-000000000001";
const tumor044 = "00000000-0000-4000-8005-000000000005";
const rt14 = "00000000-0000-4000-8007-000000000014";

test.use({ viewport: { width: 1440, height: 900 } });

async function ready(page: Page) {
  await expect(page.getByTestId("slide-stage")).toHaveAttribute("data-state", "ready", {
    timeout: 20_000,
  });
}

const bar = (page: Page) => page.getByTestId("live-top-bar");
const inspector = (page: Page) => page.getByTestId("stage-inspector");
const modes = (page: Page) => bar(page).getByTestId("mode-switch").getByRole("radio");

test("the top bar of RT-14 shows the task, the slide chip, the decision ring and a Submit that waits", async ({
  page,
}) => {
  test.setTimeout(90_000);
  await page.goto(`/projects/${p07}/slides/${a1}?task=${rt14}&mode=review`);
  await ready(page);

  const header = bar(page).getByTestId("slide-header");
  await expect(header).toContainText("Round 2 · CAMELYON v1.0");
  await expect(header).toContainText("Sentinel node AI evaluation · due Fri 23 Oct");
  await expect(header).not.toContainText("RT-14");
  await expect(header).not.toContainText("result set");
  await expect(bar(page).getByTestId("viewer-back")).toHaveText("My work");
  await expect(bar(page).getByTestId("viewer-back")).toHaveAttribute(
    "title",
    "Back to My work. Every answer is saved",
  );

  const chip = bar(page).getByTestId("slide-picker");
  await expect(chip).toHaveText("A1 · H&E");
  await expect(chip.locator('[data-slot="slide-thumb"]')).toBeVisible();
  const chipBox = await chip.boundingBox();
  expect(chipBox?.x ?? 0).toBeLessThan(480);
  expect(chipBox?.width ?? 0).toBeGreaterThan(120);
  expect(chipBox?.width ?? 0).toBeLessThan(165);

  const progress = bar(page).getByTestId("slide-progress");
  await expect(progress.getByTestId("decision-ring")).toHaveText("87%");
  await expect(progress).toContainText("Slide 8 of 12");
  await expect(progress).toContainText("about 1 h 20 min left");
  await expect(progress.getByTestId("viewed-ring")).toHaveCount(0);

  await expect(modes(page)).toHaveText(["Guided", "Review", "Annotate"]);
  await expect(modes(page).filter({ hasText: "Review" })).toBeChecked();

  const submit = bar(page).getByTestId("top-submit");
  await expect(submit).toBeDisabled();
  await expect(submit).toHaveAccessibleDescription("7 objects are still open.");

  await bar(page).getByTestId("progress-trigger").click();
  const popover = page.getByRole("dialog", { name: "Review progress" });
  await expect(popover).toContainText("48 of 55");
  await expect(popover.locator('[data-slot="progress-ring"]')).toHaveText("87%");
  await expect(popover.locator('[data-slot="legend-added"]')).toHaveText("Added, T6⁺1");
  await expect(popover).toContainText("Still open7");
  await expect(popover).toContainText("of the tissue seen at 10x or more");
  await page.keyboard.press("Escape");

  await expect(inspector(page).getByRole("tab", { name: /^Opinion/ })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Submit" })).toHaveCount(1);

  const card = page.getByTestId("object-foot");
  const typeBar = page.getByTestId("cell-type-bar");
  for (let left = 7; left > 0; left -= 1) {
    const goTo = page.getByRole("button", { name: /, the first open object$/ });
    const object = /^Go to (\S+),/.exec((await goTo.textContent()) ?? "")?.[1] ?? "";
    await goTo.click();
    await expect(card).toHaveAttribute("data-object", object);
    if (object.includes("·C")) {
      await expect(typeBar).toHaveAttribute("aria-label", `Type for ${object}`);
      await typeBar.getByRole("button", { name: /Agree/ }).click();
      await expect(typeBar).toHaveAttribute("data-chosen", "keep");
    } else {
      await card.locator('button[data-counts-as="agree"]').click();
    }
    await expect(page.getByTestId("inspector-objects")).toContainText(`${55 - left + 1} of 55`);
    await card.getByRole("button", { name: "Close" }).click();
  }
  await expect(progress.getByTestId("decision-ring")).toHaveAttribute("aria-label", /^100% done/);
  await expect(submit).toBeEnabled();
  await expect(submit).toHaveAccessibleDescription("Send your decisions and answers on this slide");

  await bar(page).getByTestId("progress-trigger").click();
  await expect(popover).toContainText("55 of 55");
  await expect(popover).toContainText("Still open0");
  await page.keyboard.press("Escape");
  await submit.click();
  const confirmDialog = page.getByTestId("submit-dialog");
  await expect(confirmDialog).toBeVisible();
  await confirmDialog.getByTestId("dialog-submit").click();
  await expect(page.getByRole("dialog", { name: /submitted/ })).toBeVisible();
});

test("guided review checks Guided, and the account menu leads back to Parfocal home", async ({
  page,
}) => {
  await page.goto(`/projects/${p07}/slides/${a1}?task=${rt14}&mode=guided`);
  await ready(page);
  await expect(modes(page)).toHaveText(["Guided", "Review", "Annotate"]);
  await expect(modes(page).filter({ hasText: "Guided" })).toBeChecked();
  await expect(bar(page).getByTestId("slide-picker")).toHaveCount(0);
  await expect(bar(page).getByTestId("guided-slide-chip")).toHaveText("A1 · H&E");

  await bar(page).getByRole("button", { name: "Account menu" }).click();
  await page.getByRole("menuitem", { name: "Parfocal home" }).click();
  await expect(page).toHaveURL(/\/(\?.*)?$/);
  await expect(bar(page)).toHaveCount(0);
});

test("a slide opened without a task keeps Annotate, the tissue ring and its folder facts", async ({
  page,
}) => {
  await page.goto(`/projects/${p07}/slides/${tumor044}?mode=look&as=DH`);
  await ready(page);
  await expect(modes(page)).toHaveText(["Look", "Annotate"]);
  await expect(bar(page).getByTestId("viewed-ring")).toBeVisible();
  await expect(bar(page).getByTestId("decision-ring")).toHaveCount(0);
  await expect(bar(page).getByTestId("slide-header")).toContainText("result set");
  await expect(bar(page).getByRole("button", { name: "Submit" })).toHaveCount(0);
  await expect(inspector(page).getByRole("tab", { name: /^Opinion/ })).toHaveCount(0);
});

test("a plain slide opened on the Opinion tab falls back to Objects", async ({ page }) => {
  await page.goto(`/projects/${p07}/slides/${tumor044}?mode=look&tab=opinion&as=DH`);
  await ready(page);
  await expect(inspector(page)).toHaveAttribute("data-tab", "objects");
  await expect(page.getByText("No opinion asked")).toHaveCount(0);
});

test("the reason Submit waits is a tooltip on the button at every width", async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto(`/projects/${p07}/slides/${a1}?task=${rt14}&mode=review`);
  await ready(page);
  const submit = bar(page).getByTestId("top-submit");
  const tip = page.getByTestId("top-submit-tip");
  await expect(submit).toHaveAccessibleDescription("7 objects are still open.");
  await expect(submit).not.toHaveAttribute("title");
  const overflow = () => bar(page).evaluate((node) => node.scrollWidth - node.clientWidth);
  for (const width of [1720, 1280, 1024]) {
    await page.setViewportSize({ width, height: 720 });
    await expect(tip).toHaveCount(0);
    await submit.hover({ force: true });
    await expect(tip).toHaveText("7 objects are still open.");
    await page.mouse.move(400, 500);
    await expect(tip).toHaveCount(0);
  }
  await submit.focus();
  await expect(submit).toBeFocused();
  await expect(tip).toHaveText("7 objects are still open.");
  await page.setViewportSize({ width: 1280, height: 720 });
  await expect.poll(overflow).toBe(0);
});
