import { expect, type Page, test } from "./a11y.ts";
import {
  amount,
  around,
  drag,
  drawnCells,
  expectAmount,
  finishedTask,
  guide,
  line,
  openCount,
  openStage,
  ownTask,
  railButton,
  save,
  setId,
  share,
  togetherTask,
  walkToCell,
} from "./counting.ts";
import { onSystem } from "./on-system.ts";

test.use({ viewport: { width: 1440, height: 900 } });
test.describe.configure({ timeout: 120_000 });

const noFocus = (page: Page) =>
  page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());

test("a slide is finished with the keyboard alone", async ({ page }) => {
  await openCount(page);
  await noFocus(page);
  await expect(guide(page)).toBeVisible();
  const open = await amount(page, "undefined");
  const positive = await amount(page, "positive");
  expect(open).toBeGreaterThan(5);
  await page.keyboard.press("j");
  await expect(guide(page)).toHaveAttribute("data-step", "undefined");
  for (let left = open; left > 2; left -= 1) {
    await expect(line(page)).toContainText(`Undefined cell 1 of ${left}`);
    await page.keyboard.press(left % 2 === 0 ? "p" : "n");
    await expectAmount(page, "undefined", left - 1);
  }
  expect(await amount(page, "positive")).toBeGreaterThan(positive);
  await page.keyboard.press("Enter");
  await expect(guide(page)).toHaveAttribute("data-step", "finish");
  await page.keyboard.press("Enter");
  const dialog = page.getByTestId("submit-count");
  await expect(dialog.getByTestId("submit-undefined")).toHaveText(
    /^2 undefined cells remain\. They could move the share to between \d+\.\d% and \d+\.\d%\.$/,
  );
  await expect(dialog.getByRole("button", { name: "Submit the count" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(dialog).toBeHidden();
  await expect(save(page)).toHaveAttribute("data-save", "locked");
  await expect(page.getByTestId("count-status")).toContainText("Submitted by Lenka Malá");
  await expect(railButton(page, "Loop")).toBeDisabled();

  await openStage(page, `task=${togetherTask}&mode=count&as=DH`);
  await page.getByRole("button", { name: "Open it again" }).click();
  await expect(guide(page)).toBeVisible();
  await expect(save(page)).toHaveAttribute("data-save", "saved");
});

test("a slide that cannot be counted is submitted with the reason", async ({ page }) => {
  await openCount(page);
  await guide(page).getByText("3. Finish").click();
  await guide(page).getByRole("button", { name: "Cannot be counted" }).click();
  const dialog = page.getByTestId("submit-count");
  const submit = dialog.getByRole("button", { name: "Submit as not countable" });
  await expect(submit).toBeDisabled();
  await dialog.getByText("The stain failed").click();
  await submit.click();
  await expect(page.getByTestId("count-status")).toContainText(
    "The slide could not be counted. The stain failed.",
  );
  await expect(share(page)).toHaveCount(0);
});

test("people who count alone see no other count until all have submitted", async ({ page }) => {
  await openCount(page, ownTask);
  const status = page.getByTestId("count-status");
  await expect(status).toContainText("Everyone counts alone.");
  await expect(status.getByRole("listitem").filter({ hasText: "Simona" })).toContainText(
    "Submitted",
  );
  await openCount(page, finishedTask);
  const before = await share(page).textContent();
  await status.getByText("Daniel Hruška").click();
  await expect(share(page)).not.toHaveText(before ?? "", { timeout: 15_000 });
  await expect(save(page)).toHaveAttribute("data-save", "locked");
});

test("the help of the percentage opens by mouse and by keyboard", async ({ page }) => {
  await openCount(page);
  const help = page.getByRole("button", { name: "What the percentage covers" });
  const about = page.getByTestId("stain-about");
  await expect(about).toHaveCount(0);
  await expect(page.getByText("Without chosen regions every cell")).toHaveCount(0);
  await help.click();
  await expect(about).toContainText("Positive cells of all positive and negative ones.");
  const words = await about.textContent();
  await page.keyboard.press("Escape");
  await expect(about).toHaveCount(0);
  await help.focus();
  await page.keyboard.press("Enter");
  await expect(about).toHaveText(words ?? "");
  await page.keyboard.press("Escape");
  await expect(about).toHaveCount(0);
  await expect(share(page)).toHaveText(/^\d+\.\d% positive of [\d,]+ counted cells$/);
});

test("every tool is named on the rail, on the slide and by the pointer, and Escape leaves it", async ({
  page,
}) => {
  await openCount(page);
  const { spot } = await walkToCell(page);
  await page.keyboard.press("Escape");
  await noFocus(page);
  const tools = [
    { key: "l", name: "Loop", tool: "count-loop", says: "Draw around cells to select them" },
    { key: "d", name: "Add a cell", tool: "count-add", says: "Draw around a missed cell" },
    { key: "m", name: "Merge cells", tool: "count-merge", says: "Click the parts of one cell" },
    { key: "r", name: "Reshape a cell", tool: "count-reshape", says: "Click the cell to reshape" },
  ];
  const stage = page.getByTestId("slide-stage");
  for (const { key, name, tool, says } of tools) {
    await page.keyboard.press(key);
    await expect(railButton(page, name)).toHaveAttribute("aria-pressed", "true");
    await expect(line(page)).toHaveAttribute("data-tool", tool);
    await expect(line(page)).toContainText(says);
    await expect(line(page)).toContainText("stops");
    await expect(stage).toHaveAttribute("data-tool", tool);
    await page.mouse.move(spot.x, spot.y);
    const cursor = await page.evaluate(
      ({ x, y }) => getComputedStyle(document.elementFromPoint(x, y) ?? document.body).cursor,
      spot,
    );
    expect(cursor).toContain("data:image/svg+xml");
    await page.keyboard.press("Escape");
    await expect(line(page)).toHaveAttribute("data-tool", "count-select");
    await expect(railButton(page, "Select")).toHaveAttribute("aria-pressed", "true");
  }
  await page.keyboard.press("d");
  await drag(page, around(spot, 26));
  await expect(line(page)).toContainText("Is this cell positive or negative?");
  await page.keyboard.press("Escape");
  await expect(line(page)).toContainText("Draw around a missed cell");
  await page.keyboard.press("Escape");
  await page.mouse.click(spot.x, spot.y);
  await expect(line(page)).toContainText("1 cell selected");
  await expect(line(page)).toContainText("Positive");
  await expect(save(page)).toHaveText("Saved");
  await page.keyboard.down("h");
  await expect(drawnCells(page)).toHaveAttribute("data-hidden", "true");
  await page.keyboard.up("h");
  await expect(drawnCells(page)).not.toHaveAttribute("data-hidden", "true");
});

test("the plain viewer shows finished counts and leads to a counting task", async ({ page }) => {
  await openStage(page, `set=${setId}&as=SM`);
  const panel = page.getByTestId("stain-panel");
  await panel.getByRole("button", { name: /^Show the counts of stained cells in / }).click();
  await expect(panel.getByTestId("finished-count").first()).toContainText(
    /positive of [\d,]+ counted cells/,
  );
  await expect(panel.getByRole("slider")).toHaveCount(0);
  await expect(page.getByTestId("count-rail")).toHaveCount(0);
  await openStage(page, `set=${setId}&as=DH`);
  await panel.getByRole("button", { name: /^Show the counts of stained cells in / }).click();
  await panel.getByRole("button", { name: "Create a counting task" }).click();
  await expect(page).toHaveURL(/\/tasks\/new\?kind=count&slide=.+&resultSet=.+/);
});

test("the header counts the slides of the task and says which number is the result", async ({
  page,
}) => {
  await openCount(page);
  const progress = page.getByTestId("slide-progress");
  await expect(progress).toContainText(/Slide 1 of \d+/);
  await expect(progress).not.toContainText("Slide 8 of 12");
  await expect(progress).not.toContainText("left");
  await expect(page.getByTestId("count-scope")).toHaveText(/^Result of this task, /);
  await noFocus(page);
  const positive = railButton(page, "Positive");
  await expect(positive).toHaveAttribute("aria-disabled", "true");
  await positive.hover();
  await expect(page.getByText("Select cells first.")).toBeVisible();
  await guide(page).getByText("1. Cutoff").click();
  await expect(page.getByTestId("stain-axis")).toHaveText("0.00.20.40.60.81.01.2");
});

test("on Windows every key is written the Windows way and works", async ({ page }) => {
  await onSystem(page, "Win32");
  await openCount(page);
  await noFocus(page);
  const rail = page.getByTestId("count-rail");
  await expect(rail.getByRole("button", { name: "Undo (Ctrl+Z)" })).toBeVisible();
  const positive = await amount(page, "positive");
  await page.keyboard.press("j");
  await expect(guide(page)).toContainText("Shift+J");
  await expect(page.locator("body")).not.toContainText(/[⌘⇧⌥⌃⌫]/);
  await page.keyboard.press("p");
  await expectAmount(page, "positive", positive + 1);
  await page.keyboard.press("Control+z");
  await expectAmount(page, "positive", positive);
});
