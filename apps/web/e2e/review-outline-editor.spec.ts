import { expect, type Locator, type Page, test } from "./a11y.ts";
import { cameraAtRest } from "./camera-rest.ts";

const p07 = "00000000-0000-4000-8003-000000000007";
const rt14 = "00000000-0000-4000-8007-000000000014";
const a1 = "00000000-0000-4000-8005-000000000001";

test.use({ viewport: { width: 1440, height: 900 } });
test.describe.configure({ timeout: 120_000 });

async function openGuided(page: Page, object = "T3") {
  await page.goto(`/projects/${p07}/slides/${a1}?task=${rt14}&mode=guided&object=${object}`);
  const panel = page.getByTestId("stage-review-objects");
  await expect(panel).toHaveAttribute("data-ready", "true", { timeout: 25_000 });
  const start = page.getByRole("button", { name: "Got it, start" });
  if (await start.isVisible()) await start.click();
  await expect(panel).toHaveAttribute("data-current", object);
  return panel;
}

async function openEditor(page: Page, panel: Locator) {
  await panel.getByRole("button", { name: /Edit shape|Adjust the outline/ }).click();
  const bar = panel.getByTestId("shape-edit-bar");
  await expect(bar).toHaveAttribute("data-tool", "handles");
  await cameraAtRest(page);
  return bar;
}

function editsSent(page: Page) {
  const sent: string[] = [];
  page.on("request", (request) => {
    if (request.method() !== "GET" && request.url().includes("/edits/"))
      sent.push(request.method());
  });
  return sent;
}

async function corners(page: Page) {
  const spots: { x: number; y: number }[] = [];
  for (const point of await page.getByTestId("outline-point").all()) {
    const box = await point.boundingBox();
    if (box !== null) spots.push({ x: box.x + box.width / 2, y: box.y + box.height / 2 });
  }
  const [xs, ys] = [spots.map(({ x }) => x), spots.map(({ y }) => y)];
  return {
    left: Math.min(...xs),
    right: Math.max(...xs),
    top: Math.min(...ys),
    bottom: Math.max(...ys),
  };
}

async function paint(page: Page, from: readonly [number, number], to: readonly [number, number]) {
  await page.mouse.move(...from);
  await page.mouse.down();
  await page.mouse.move(...to, { steps: 10 });
  await page.mouse.up();
}

async function paintThree(page: Page, bar: Locator) {
  const box = await corners(page);
  await bar.getByRole("radio", { name: "Brush" }).click();
  await expect(page.getByTestId("brush-map")).toBeVisible();
  const map = () => page.getByTestId("brush-map").getAttribute("d");
  const x = (box.left + box.right) / 2;
  for (const share of [0.25, 0.5, 0.75]) {
    const before = await map();
    const y = box.top + (box.bottom - box.top) * share;
    await paint(page, [x, y], [box.right + 30, y]);
    await expect.poll(map).not.toBe(before);
  }
}

const actionsOf = (bar: Locator) =>
  bar
    .getByRole("button")
    .allInnerTexts()
    .then((names) => names.map((name) => name.trim()));

test("each tool shows its own help and its own actions, by mouse and by arrow keys", async ({
  page,
}) => {
  const panel = await openGuided(page);
  const bar = await openEditor(page, panel);
  const help = bar.getByTestId("outline-help");
  const tools = bar.getByRole("radiogroup", { name: "Tool" });
  await expect(tools.getByRole("radio")).toHaveText(["Move points", "Brush", "Split", "Merge"]);
  await expect(help).toContainText("Drag a point to move it");
  expect(await actionsOf(bar)).toEqual([
    "Undo",
    "Redo",
    "Remove point",
    "Reset to the AI outline",
    "Draw from scratch",
    "Cancel",
    "Done",
  ]);
  await expect(bar.getByRole("button", { name: "Undo" })).toBeDisabled();
  await expect(bar.getByRole("button", { name: "Remove point" })).toBeDisabled();
  for (const name of ["Undo", "Remove point", "Cancel"]) {
    const border = await bar
      .getByRole("button", { name })
      .evaluate((node) => getComputedStyle(node).borderTopColor);
    expect(border).not.toBe("rgba(0, 0, 0, 0)");
  }

  await tools.getByRole("radio", { name: "Brush" }).click();
  await expect(help).toContainText("Paint to add to T3");
  expect(await actionsOf(bar)).toEqual([
    "Undo",
    "Redo",
    "Reset to the AI outline",
    "Cancel",
    "Done",
  ]);

  await page.keyboard.press("ArrowRight");
  await expect(bar).toHaveAttribute("data-tool", "cut");
  await expect(help).toContainText("Draw a line across T3");
  expect(await actionsOf(bar)).toEqual(["Cancel"]);

  await page.keyboard.press("ArrowRight");
  await expect(bar).toHaveAttribute("data-tool", "merge");
  await expect(help).toContainText("Click the regions to merge with T3");
  expect(await actionsOf(bar)).toEqual(["Cancel", "Merge regions"]);
  await expect(bar.getByRole("button", { name: "Merge regions" })).toBeDisabled();

  await tools.getByRole("radio", { name: "Move points" }).click();
  await bar.getByRole("button", { name: "Draw from scratch" }).click();
  await expect(help).toContainText("Click around T3");
  expect(await actionsOf(bar)).toEqual(["Undo", "Redo", "Cancel drawing", "Finish outline"]);
  await bar.getByRole("button", { name: "Cancel drawing" }).click();
  await bar.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(bar).toHaveCount(0);
});

test("three brush strokes are one saved version, and Cancel saves none", async ({ page }) => {
  const sent = editsSent(page);
  const panel = await openGuided(page);
  let bar = await openEditor(page, panel);
  await paintThree(page, bar);
  expect(sent).toEqual([]);
  await page.keyboard.press("ControlOrMeta+z");
  await expect(bar.getByRole("button", { name: "Redo" })).toBeEnabled();
  await page.keyboard.press("Shift+ControlOrMeta+z");
  await expect(bar.getByRole("button", { name: "Redo" })).toBeDisabled();
  await bar.getByRole("radio", { name: "Move points" }).click();
  await expect(page.getByTestId("outline-editor")).toBeVisible();
  await bar.getByRole("radio", { name: "Brush" }).click();
  expect(sent).toEqual([]);
  await bar.getByRole("button", { name: "Done" }).click();
  await expect(bar).toHaveCount(0);
  const history = panel.getByTestId("object-edit-history");
  await expect(history.getByRole("listitem")).toHaveCount(2);
  await expect(history.getByRole("listitem").first()).toHaveAttribute("data-count", "1");
  expect(sent).toEqual(["PUT"]);

  bar = await openEditor(page, panel);
  await paintThree(page, bar);
  await bar.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(bar).toHaveCount(0);
  await expect(panel.getByTestId("kept-outline")).toHaveCount(0);
  expect(sent).toEqual(["PUT"]);
});

test("stepping to the next object saves the painted outline once", async ({ page }) => {
  const sent = editsSent(page);
  const panel = await openGuided(page);
  const bar = await openEditor(page, panel);
  await paintThree(page, bar);
  await page.keyboard.press("j");
  await expect(panel).not.toHaveAttribute("data-current", "T3");
  await expect.poll(() => sent).toEqual(["PUT"]);
  await expect(page.getByTestId("review-object-outlines")).toHaveAttribute("data-reviewed", "T3");
  await expect(panel.getByTestId("kept-outline")).toHaveCount(0);
});

test("an outline is still there after the window closed in the middle", async ({
  page,
  context,
}) => {
  const panel = await openGuided(page);
  await paintThree(page, await openEditor(page, panel));
  await page.close();

  const again = await context.newPage();
  const sent = editsSent(again);
  const reopened = await openGuided(again, "T5");
  const notice = reopened.getByTestId("kept-outline");
  await expect(notice).toContainText("The outline of T3 was not saved");
  await notice.getByRole("button", { name: "Go on editing" }).click();
  await expect(reopened).toHaveAttribute("data-current", "T3");
  const bar = reopened.getByTestId("shape-edit-bar");
  await expect(bar.getByRole("button", { name: "Undo" })).toBeEnabled();
  await bar.getByRole("button", { name: "Done" }).click();
  await expect.poll(() => sent).toEqual(["PUT"]);
  await expect(again.getByTestId("review-object-outlines")).toHaveAttribute("data-reviewed", "T3");
  await expect(notice).toHaveCount(0);
});

test("a half drawn outline is still there after the window closed", async ({ page, context }) => {
  const panel = await openGuided(page);
  const bar = await openEditor(page, panel);
  await bar.getByRole("button", { name: "Draw from scratch" }).click();
  for (const [x, y] of [
    [420, 300],
    [520, 300],
    [520, 400],
  ] as const)
    await page.mouse.click(x, y);
  await expect(bar.getByRole("button", { name: "Undo" })).toBeEnabled();
  await page.close();

  const again = await context.newPage();
  const sent = editsSent(again);
  const reopened = await openGuided(again, "T5");
  const notice = reopened.getByTestId("kept-outline");
  await expect(notice).toContainText("The outline of T3 was not saved");
  await notice.getByRole("button", { name: "Go on editing" }).click();
  const later = reopened.getByTestId("shape-edit-bar");
  await expect(later.getByRole("button", { name: "Undo" })).toBeEnabled();
  await later.getByRole("button", { name: "Finish outline" }).click();
  await later.getByRole("button", { name: "Done" }).click();
  await expect.poll(() => sent).toEqual(["PUT"]);
  await expect(notice).toHaveCount(0);
});

test("a window as narrow as a phone does not lose an open outline", async ({ page }) => {
  const panel = await openGuided(page);
  const bar = await openEditor(page, panel);
  await paintThree(page, bar);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByTestId("narrow-screen-notice")).toBeVisible();
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(bar).toHaveAttribute("data-tool", "brush");
  await expect(bar.getByRole("button", { name: "Undo" })).toBeEnabled();
});

test("the object card names its object once in the head", async ({ page }) => {
  const panel = await openGuided(page);
  const where = panel.locator('[data-part="where"]');
  await expect(where.locator('[data-slot="object-facts"]')).not.toContainText("T3");
  await expect(where.getByText("T3", { exact: true })).toHaveCount(1);
});
