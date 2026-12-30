import { readFile } from "node:fs/promises";
import { expect, type Page, test } from "./a11y.ts";
import {
  amount,
  around,
  card,
  drag,
  drawnCells,
  expectAmount,
  line,
  openCount,
  pickedSpot,
  rail,
  railButton,
  refuseNextSaves,
  save,
  share,
  stageBox,
  stateBar,
  stateButton,
  walkToCell,
} from "./counting.ts";

test.use({ viewport: { width: 1440, height: 900 } });
test.describe.configure({ timeout: 90_000 });

const saved = (page: Page) => expect(save(page)).toHaveAttribute("data-save", "saved");

test("cells are selected by a click, a box and a loop, set by button and key, and undone", async ({
  page,
}) => {
  await openCount(page);
  const { spot, cell } = await walkToCell(page);
  await page.keyboard.press("Escape");
  await expect(drawnCells(page)).toHaveAttribute("data-selected", "0");

  await page.mouse.click(spot.x, spot.y);
  await expect(drawnCells(page)).toHaveAttribute("data-picked", String(cell));
  const [positive, negative, open] = [
    await amount(page, "positive"),
    await amount(page, "negative"),
    await amount(page, "undefined"),
  ];
  await expect(stateBar(page)).toHaveAttribute("data-place", "cell");
  await stateButton(page, "Positive").click();
  await expect(stateButton(page, "Positive")).toHaveAttribute("aria-pressed", "true");
  await expectAmount(page, "positive", positive + 1);
  await expectAmount(page, "undefined", open - 1);
  await expect(drawnCells(page)).toHaveAttribute("data-picked", String(cell));
  await saved(page);
  await page.keyboard.press("ControlOrMeta+z");
  await expectAmount(page, "positive", positive);
  await saved(page);

  await page.keyboard.press("Escape");
  const box = await stageBox(page);
  const corners = [
    { x: box.x + 200, y: box.y + 160 },
    { x: box.x + box.width - 260, y: box.y + box.height - 220 },
  ];
  await page.keyboard.down("Shift");
  await drag(page, corners);
  await page.keyboard.up("Shift");
  await expect(stateBar(page)).toHaveAttribute("data-place", "bottom");
  await expect(page.getByTestId("count-selected")).toHaveText(/^\d+ cells selected$/);
  const boxed = Number(await drawnCells(page).getAttribute("data-selected"));
  expect(boxed).toBeGreaterThan(2);
  await page.keyboard.press("x");
  await expect.poll(() => amount(page, "left-out")).toBeGreaterThanOrEqual(boxed);
  await page.keyboard.press("ControlOrMeta+z");
  await expectAmount(page, "positive", positive);
  await expectAmount(page, "negative", negative);

  await page.keyboard.press("Escape");
  await page.keyboard.press("l");
  await expect(line(page)).toContainText("Draw around cells to select them");
  await drag(page, around(spot, 170, 130));
  const looped = Number(await drawnCells(page).getAttribute("data-selected"));
  expect(looped).toBeGreaterThan(1);
  await page.keyboard.press("n");
  await expect(page.getByTestId("count-note")).toHaveText(`Set ${looped} cells to Negative`);
  await expect(drawnCells(page)).toHaveAttribute("data-selected", String(looped));
  await saved(page);
  await expect(page.getByTestId("stain-brush")).toHaveCount(0);
  await expect(page.getByTestId("stain-loop")).toHaveCount(0);
});

test("a change that was not saved goes back with a message, and a newer cutoff names its author", async ({
  page,
}) => {
  await openCount(page);
  await walkToCell(page);
  const positive = await amount(page, "positive");
  await refuseNextSaves(page, "failed");
  await page.keyboard.press("p");
  await expect(page.getByText("The last change was not saved and is taken back.")).toBeVisible();
  await expectAmount(page, "positive", positive);
  await expect(save(page)).toHaveAttribute("data-save", "failed");
  await refuseNextSaves(page, null);
  await page.keyboard.press("p");
  await expectAmount(page, "positive", positive + 1);
  await saved(page);

  await refuseNextSaves(page, "stale");
  await page.keyboard.press(".");
  await expect(
    page.getByText("Simona Marková changed the cutoff to 0.30. Your cutoff was not saved."),
  ).toBeVisible();
  await expect(page.getByTestId("count-cutoff")).toHaveText("0.30");
});

test("cells are added, merged and reshaped, each is undone, and the table agrees", async ({
  page,
}) => {
  await openCount(page);
  const { spot, cell } = await walkToCell(page);
  const positive = await amount(page, "positive");
  const byHand = await amount(page, "by-hand");
  const open = await amount(page, "undefined");
  await page.keyboard.press("Escape");

  await page.keyboard.press("d");
  await expect(line(page)).toContainText("Draw around a missed cell");
  const beside = { x: spot.x + 34, y: spot.y };
  await drag(page, around(beside, 30, 24));
  await expect(line(page)).toContainText("Is this cell positive or negative?");
  await stateButton(page, "Positive").click();
  await expectAmount(page, "positive", positive + 1);
  await expectAmount(page, "by-hand", byHand + 1);
  await saved(page);
  await page.keyboard.press("ControlOrMeta+z");
  await expectAmount(page, "positive", positive);
  await drag(page, around(beside, 30, 24));
  await page.keyboard.press("p");
  await expectAmount(page, "positive", positive + 1);
  await saved(page);
  await page.keyboard.press("Escape");
  await expect(line(page)).toHaveAttribute("data-tool", "count-select");

  await page.mouse.click(beside.x + 20, beside.y);
  await expect(card(page).getByTestId("cell-why")).toContainText("Added by hand");

  await page.keyboard.press("Escape");
  await page.keyboard.press("m");
  await page.mouse.click(spot.x - 6, spot.y);
  await page.mouse.click(beside.x + 20, beside.y);
  await line(page).getByRole("button", { name: "Merge 2 cells" }).click();
  await expect(line(page)).toContainText("Is this cell positive or negative?");
  await page.keyboard.press("n");
  await expect(card(page).getByTestId("cell-why")).toContainText("Reshaped by hand");
  await expectAmount(page, "positive", positive);
  await expectAmount(page, "undefined", open - 1);
  await saved(page);
  await page.keyboard.press("ControlOrMeta+z");
  await expectAmount(page, "positive", positive + 1);
  await expectAmount(page, "undefined", open);
  await saved(page);

  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await page.mouse.click(spot.x - 6, spot.y);
  const size = await card(page).getByTestId("cell-size").textContent();
  await page.keyboard.press("r");
  const corner = page.locator('[data-corner="1"]');
  await expect(corner).toBeVisible();
  const at = await corner.boundingBox();
  if (at === null) throw new Error("The corner is not on screen");
  await drag(page, [
    { x: at.x + at.width / 2, y: at.y + at.height / 2 },
    {
      x: at.x + at.width / 2 + Math.sign(at.x - spot.x) * 25,
      y: at.y + at.height / 2 + Math.sign(at.y - spot.y) * 15,
    },
  ]);
  await page.keyboard.press("Enter");
  await expect(line(page)).toContainText("Is this cell positive or negative?");
  await page.keyboard.press("p");
  await expectAmount(page, "positive", positive + 2);
  await expect(card(page).getByTestId("cell-why")).toContainText("Reshaped by hand");
  await expect(card(page).getByTestId("cell-size")).not.toHaveText(size ?? "");
  await saved(page);
  await page.keyboard.press("ControlOrMeta+z");
  await saved(page);
  await expectAmount(page, "positive", positive + 1);
  expect(cell).toBeGreaterThan(0);

  const shown = (await share(page).textContent()) ?? "";
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download the table (CSV)" }).click();
  const [head = "", whole = ""] = (await readFile(await (await download).path(), "utf8")).split(
    "\n",
  );
  const row = Object.fromEntries(
    head.split(",").map((name, column) => [name, whole.split(",")[column] ?? ""]),
  );
  expect(Number(row.positive)).toBe(await amount(page, "positive"));
  expect(Number(row.negative)).toBe(await amount(page, "negative"));
  expect(Number(row.undefined)).toBe(await amount(page, "undefined"));
  expect(shown).toContain(`${Number(row.positive_percent).toFixed(1)}%`);
});

test("two cells of the model that touch are merged into one and the merge is undone", async ({
  page,
}) => {
  await openCount(page);
  const cells = drawnCells(page);
  await expect(async () => {
    await page.keyboard.press("j");
    await expect(cells).toHaveAttribute("data-picked", "375", { timeout: 300 });
  }).toPass({ timeout: 20_000 });
  await pickedSpot(page);
  const [open, positive, negative] = [
    await amount(page, "undefined"),
    await amount(page, "positive"),
    await amount(page, "negative"),
  ];
  await page.keyboard.press("j");
  await expect(cells).toHaveAttribute("data-picked", "376");
  const second = await pickedSpot(page);
  await page.keyboard.press("Shift+J");
  await expect(cells).toHaveAttribute("data-picked", "375");
  const first = await pickedSpot(page);
  await page.keyboard.press("Escape");
  await page.keyboard.press("m");
  await page.mouse.click(second.x + 2, second.y);
  await page.mouse.click(first.x - 2, first.y);
  await expect(cells).toHaveAttribute("data-selected", "2");
  await page.keyboard.press("Enter");
  await expect(line(page)).toContainText("Is this cell positive or negative?");
  await page.keyboard.press("p");
  await expect(card(page).getByTestId("cell-why")).toContainText("Merged by hand");
  await expectAmount(page, "undefined", open - 2);
  await expectAmount(page, "positive", positive + 1);
  await saved(page);
  await page.keyboard.press("ControlOrMeta+z");
  await expectAmount(page, "undefined", open);
  await expectAmount(page, "positive", positive);
  await expectAmount(page, "negative", negative);
  await saved(page);
});

test("cells set by hand have a double outline, a tally and a filter of their own", async ({
  page,
}) => {
  await openCount(page);
  await walkToCell(page);
  const byHand = await amount(page, "by-hand");
  const byCutoff = await amount(page, "by-cutoff");
  const cells = drawnCells(page);
  const double = Number(await cells.getAttribute("data-double"));
  const all = Number(await cells.getAttribute("data-cells"));
  await page.keyboard.press("p");
  await expectAmount(page, "by-hand", byHand + 1);
  await expectAmount(page, "by-cutoff", byCutoff - 1);
  await page.keyboard.press("Shift+J");
  await pickedSpot(page);
  await expect
    .poll(async () => Number(await cells.getAttribute("data-double")))
    .toBeGreaterThan(double);
  await page.getByTestId("count-by-hand").click();
  await expect(cells).toHaveAttribute("data-group", "by-hand");
  await expect
    .poll(async () => Number(await cells.getAttribute("data-cells")))
    .toBe(Number(await cells.getAttribute("data-double")));
  await page.getByTestId("count-by-cutoff").click();
  await expect(cells).toHaveAttribute("data-double", "0");
  await page.getByTestId("count-undefined").click();
  await expect(page.getByTestId("count-undefined")).toHaveAttribute("aria-pressed", "true");
  await page.getByTestId("count-undefined").click();
  await expect(cells).toHaveAttribute("data-group", "all");
  expect(all).toBeGreaterThan(0);
  await expect(page.getByTestId("count-by-hand").locator('[data-ring="double"]')).toBeVisible();
  await expect(page.getByTestId("count-by-cutoff").locator('[data-ring="single"]')).toBeVisible();
});

test("a click on a cell tells its state, who decided it and what was measured", async ({
  page,
}) => {
  await openCount(page);
  const { spot } = await walkToCell(page);
  await page.keyboard.press("Escape");
  await page.mouse.click(spot.x, spot.y);
  const details = card(page);
  await expect(details.getByTestId("cell-state")).toHaveText("Undefined");
  await expect(details.getByTestId("cell-why")).toHaveText("Set by the cutoff");
  const darkness = Number(await details.getByTestId("cell-darkness").textContent());
  expect(Math.abs(darkness - 0.2)).toBeLessThanOrEqual(0.035);
  await expect(details.getByTestId("cell-distance")).toHaveText(
    /^(0\.0\d (darker|lighter)|At the cutoff)$/,
  );
  await expect(details.getByTestId("cell-size")).toHaveText(/^\d+\.\d µm²$/);
  await expect(details.getByTestId("cell-class")).not.toBeEmpty();
  await expect(details.getByTestId("cell-score")).toHaveText(/^0\.\d\d$/);

  await expect(details.getByRole("button", { name: "Negative" })).toHaveCount(0);
  await stateButton(page, "Negative").click();
  await expect(details.getByTestId("cell-state")).toHaveText("Negative");
  await expect(details.getByTestId("cell-why")).toContainText("Set by hand, Lenka Malá");
  await expect(details.getByTestId("cell-darkness")).toHaveText(darkness.toFixed(2));
  await details.getByRole("button", { name: "Let the cutoff decide" }).click();
  await expect(details.getByTestId("cell-why")).toHaveText("Set by the cutoff");
  await expect(rail(page)).toBeVisible();
});
