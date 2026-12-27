import { expect, type Page, test } from "./a11y.ts";
import {
  amount,
  expectAmount,
  guide,
  openCount,
  ownTask,
  railButton,
  save,
  walkToCell,
} from "./counting.ts";

test.use({ viewport: { width: 1440, height: 900 } });
test.describe.configure({ timeout: 90_000 });

async function openCutoff(page: Page) {
  await openCount(page, ownTask);
  await guide(page).getByText("1. Cutoff").click();
  await expect(guide(page).getByTestId("stain-histogram")).toBeVisible();
  return guide(page);
}

test("the cutoff recounts the cells at once, follows the mouse and is kept", async ({ page }) => {
  const panel = await openCutoff(page);
  const cutoff = panel.getByRole("slider", { name: "Positive from this darkness" });
  const value = panel.getByTestId("count-cutoff");
  await expect(value).toHaveText("0.20");
  const before = await amount(page, "positive");
  await cutoff.focus();
  for (let press = 0; press < 5; press += 1) await page.keyboard.press("PageUp");
  await expect(value).toHaveText("0.45");
  expect(await amount(page, "positive")).toBeLessThan(before);
  await expect(save(page)).toHaveAttribute("data-save", "saved");

  const box = await cutoff.boundingBox();
  if (box === null) throw new Error("The cutoff is not on screen");
  const middle = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  await page.mouse.move(middle.x, middle.y);
  await page.mouse.down();
  await page.mouse.move(middle.x - 60, middle.y, { steps: 6 });
  await expect(value).not.toHaveText("0.45");
  await page.mouse.up();
  await railButton(page, "Undo").click();
  await expect(value).toHaveText("0.45");
  await expect(save(page)).toHaveAttribute("data-save", "saved");
  const after = await amount(page, "positive");
  await page.reload();
  await expect(page.getByTestId("count-share")).toBeVisible({ timeout: 40_000 });
  await expectAmount(page, "positive", after);

  await page.keyboard.press(",");
  await guide(page).getByText("1. Cutoff").click();
  await expect(value).toHaveText("0.44");
  await panel.getByRole("button", { name: "Raise Width of the undefined band" }).click();
  await expect(panel.getByRole("textbox", { name: "Width of the undefined band" })).toHaveValue(
    "0.04",
  );
});

test("a class can be left out and a cell can give the brown of the slide", async ({ page }) => {
  const panel = await openCutoff(page);
  const positive = await amount(page, "positive");
  await panel.getByText("Counting options").click();
  const options = panel.getByTestId("stain-options");
  const first = options
    .getByRole("group", { name: "Classes to count" })
    .getByRole("checkbox")
    .first();
  await first.click();
  await expect.poll(() => amount(page, "left-out")).toBeGreaterThan(5);
  expect(await amount(page, "positive")).toBeLessThan(positive);
  await first.click();
  await expectAmount(page, "positive", positive);

  await walkToCell(page);
  await panel.getByText("1. Cutoff").click();
  await panel.getByText("Counting options").click();
  await options.getByRole("button", { name: "Use as brown" }).click();
  await options.getByRole("button", { name: "Use the standard colors" }).click();
  await expectAmount(page, "positive", positive);
});

test("positive cells can be graded with three cutoffs that never cross", async ({ page }) => {
  const panel = await openCutoff(page);
  await panel.getByText("Counting options").click();
  const grading = panel.getByRole("checkbox", {
    name: "Grade positive cells as weak, moderate or strong",
  });
  await grading.click();
  const from = panel.locator("dl").first();
  await expect(from).toContainText("Weak from0.20");
  await expect(from).toContainText("Moderate from0.40");
  await expect(from).toContainText("Strong from0.60");
  await expect(page.getByTestId("count-h-score")).toHaveText(/^\d+$/);
  await panel.getByRole("slider", { name: "Weak from this darkness" }).focus();
  await page.keyboard.press("End");
  await expect(from).toContainText("Weak from0.39");
  await expect(from).toContainText("Moderate from0.40");
  await grading.click();
  await expect(page.getByTestId("count-h-score")).toHaveCount(0);
});
