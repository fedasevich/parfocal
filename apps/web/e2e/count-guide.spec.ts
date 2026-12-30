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
  rail,
  railButton,
  save,
  setId,
  share,
  stageBox,
  stateBar,
  togetherTask,
  topSubmit,
  undefinedList,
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
  for (let left = open; left > 2; left -= 1) {
    await expect(line(page)).toContainText(`Undefined cell 1 of ${left}`);
    await page.keyboard.press(left % 2 === 0 ? "p" : "n");
    await expectAmount(page, "undefined", left - 1);
  }
  expect(await amount(page, "positive")).toBeGreaterThan(positive);
  await page.keyboard.press("Enter");
  const dialog = page.getByTestId("submit-count");
  await expect(dialog.getByTestId("submit-undefined")).toHaveText(
    /^2 undefined cells remain\. They could move the share to between \d+\.\d% and \d+\.\d%\.$/,
  );
  await expect(dialog.getByRole("button", { name: "Submit", exact: true })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("dialog", { name: /^Slide \d+ submitted$/ })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(save(page)).toHaveAttribute("data-save", "locked");
  await expect(topSubmit(page)).toBeDisabled();
  await expect(topSubmit(page)).toHaveAttribute("data-submitted", "true");
  await expect(page.getByTestId("count-status")).toContainText("Submitted by Lenka Malá");
  await expect(railButton(page, "Loop")).toBeDisabled();

  await openStage(page, `task=${togetherTask}&mode=count&as=DH`);
  await page.getByRole("button", { name: "Open it again" }).click();
  await expect(guide(page)).toBeVisible();
  await expect(save(page)).toHaveAttribute("data-save", "saved");
});

test("a slide that cannot be counted is submitted with the reason", async ({ page }) => {
  await openCount(page);
  await topSubmit(page).click();
  const dialog = page.getByTestId("submit-count");
  await dialog.getByRole("button", { name: "Cannot be counted" }).click();
  const submit = dialog.getByRole("button", { name: "Submit as not countable" });
  await expect(submit).toBeDisabled();
  await dialog.getByText("The stain failed").click();
  await submit.click();
  await page.keyboard.press("Escape");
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
    { key: "d", name: "Draw a cell", tool: "count-add", says: "Draw around a missed cell" },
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
  await expect(line(page)).not.toContainText("Positive");
  await expect(stateBar(page).getByRole("button")).toHaveText([
    /Positive/,
    /Negative/,
    /Undefined/,
    /Left out/,
    "",
  ]);
  await expect(page.getByTestId("cell-shape")).toBeVisible();
  await expect(save(page)).toHaveAttribute("data-save", "saved");
  await expect(rail(page)).not.toContainText("Saved");
  await expect(railButton(page, "Undo")).toHaveCount(0);
  await page.keyboard.down("o");
  await expect(drawnCells(page)).toHaveAttribute("data-hidden", "true");
  await page.keyboard.up("o");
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
  await expect(progress.getByTestId("decision-ring")).toBeVisible();
  await expect(page.getByTestId("count-scope")).toHaveText(/^Result of this task, /);
  await expect(page.getByTestId("stain-axis")).toHaveText("0.00.20.40.60.81.01.2");
  await expect(page.getByRole("tab", { name: /Cutoff|Undefined|Finish/ })).toHaveCount(0);
});

test("on Windows every key is written the Windows way and works", async ({ page }) => {
  await onSystem(page, "Win32");
  await openCount(page);
  await noFocus(page);
  const positive = await amount(page, "positive");
  await page.keyboard.press("j");
  await page.getByTestId("count-undefined-list").click();
  await expect(undefinedList(page)).toContainText("Shift+J");
  await expect(page.locator("body")).not.toContainText(/[⌘⇧⌥⌃⌫]/);
  await page.keyboard.press("p");
  await expectAmount(page, "positive", positive + 1);
  await page.keyboard.press("Control+z");
  await expectAmount(page, "positive", positive);
});

test("Pan and a plain drag move the slide and never select, Shift draws a box", async ({
  page,
}) => {
  await openCount(page);
  const { spot } = await walkToCell(page);
  await page.keyboard.press("Escape");
  const box = await stageBox(page);
  const middle = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  const path = [middle, { x: middle.x + 120, y: middle.y + 60 }];
  const cursor = () =>
    page.evaluate(
      ({ x, y }) => getComputedStyle(document.elementFromPoint(x, y) ?? document.body).cursor,
      spot,
    );
  const where = () => drawnCells(page).getAttribute("data-looks-at");
  for (const key of ["v", "h"]) {
    await page.keyboard.press(key);
    const before = await where();
    await drag(page, path);
    await expect.poll(where).not.toBe(before);
    await expect(drawnCells(page)).toHaveAttribute("data-selected", "0");
    await expect(page.getByTestId("count-box")).toHaveCount(0);
    expect(await cursor()).not.toContain("crosshair");
  }
  await expect(railButton(page, "Pan")).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("v");
  await page.keyboard.down("Shift");
  await expect.poll(cursor).toBe("crosshair");
  await page.keyboard.up("Shift");
});

test("undefined cells open as a list of pictures that leads to each cell", async ({ page }) => {
  await openCount(page);
  const open = await amount(page, "undefined");
  await page.getByTestId("count-undefined-list").click();
  const list = undefinedList(page);
  await expect(list).toHaveAttribute("data-cells", String(open));
  const tiles = list.locator('[data-slot="gallery-tile"]');
  await expect(tiles.first()).toHaveAttribute("data-picture", "ready", { timeout: 20_000 });
  const cell = await tiles.nth(2).getAttribute("data-cell");
  await tiles.nth(2).click();
  await expect(drawnCells(page)).toHaveAttribute("data-picked", cell ?? "");
  await noFocus(page);
  await page.keyboard.press("n");
  await expect(list).toHaveAttribute("data-cells", String(open - 1));
  await expect(list.locator(`[data-cell="${cell}"]`)).toHaveCount(0);
});

test("one click on a missed cell outlines it and one key counts it", async ({ page }) => {
  await openCount(page);
  const { spot } = await walkToCell(page);
  await page.keyboard.press("Escape");
  await noFocus(page);
  const positive = await amount(page, "positive");
  await page.keyboard.press("s");
  await expect(line(page)).toContainText("Click the middle of a missed cell");
  await page.mouse.click(spot.x, spot.y);
  await expect(page.getByTestId("count-note")).toHaveText("This cell is already counted", {
    timeout: 20_000,
  });
  await expectAmount(page, "positive", positive);
  const empty = { x: spot.x + 24, y: spot.y + 168 };
  await page.mouse.click(empty.x, empty.y);
  await expect(page.getByTestId("count-asked")).toBeVisible({ timeout: 20_000 });
  await page.keyboard.press("p");
  await expectAmount(page, "positive", positive + 1);
  await page.keyboard.press("ControlOrMeta+z");
  await expectAmount(page, "positive", positive);
});
