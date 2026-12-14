import { expect, type Locator, type Page, test } from "./a11y.ts";

const p07 = "00000000-0000-4000-8003-000000000007";
const a1 = "00000000-0000-4000-8005-000000000001";
const tumor044 = "00000000-0000-4000-8005-000000000005";
const annotateTask = "00000000-0000-4000-8007-000000000021";
const samSet = "00000000-0000-4000-8006-000000000002";
const sentence = "Editing and decisions happen in a task.";

test.describe.configure({ timeout: 90_000 });
test.use({ viewport: { width: 1440, height: 900 } });

async function ready(page: Page) {
  const stage = page.getByTestId("slide-stage");
  await expect(stage).toHaveAttribute("data-state", "ready", { timeout: 30_000 });
  return stage;
}

async function clickUntilPicked(page: Page, stage: Locator, marker: Locator) {
  const box = (await stage.boundingBox()) ?? { x: 0, y: 0, width: 800, height: 600 };
  let picked = "";
  for (let y = 120; y < box.height - 120 && picked === ""; y += 14) {
    for (let x = 120; x < box.width - 360 && picked === ""; x += 14) {
      await page.mouse.click(box.x + x, box.y + y);
      await page.waitForTimeout(60);
      picked = (await marker.getAttribute("data-picked")) ?? "";
    }
  }
  return picked;
}

async function expectShape(outline: Locator) {
  await expect(outline).toBeVisible();
  expect(await outline.locator("path").getAttribute("d")).toMatch(/^M[\d. LM-]+Z$/);
}

async function expectTaskNote(card: Locator) {
  await expect(card).toBeVisible();
  const note = card.getByTestId("picked-in-task-note");
  await expect(note).toContainText(sentence);
  await expect(note.getByTestId("start-task-with-slide")).toBeVisible();
  await expect(card.locator("button:disabled, [aria-disabled='true']")).toHaveCount(0);
  await expect(card.getByRole("button")).toHaveText(["Start a task with this slide"]);
  await expect(card.getByRole("group")).toHaveCount(0);
  await expect(card.getByTestId("picked-cell-class")).toHaveCount(0);
}

test("picking an AI cell outside a task shows its facts, the sentence and the button, and no edit control", async ({
  page,
}) => {
  await page.goto(`/projects/${p07}/slides/${a1}?as=DH`);
  const stage = await ready(page);
  const cells = page.locator(`[data-testid="result-set-cells"][data-set="${samSet}"]`);
  await expect(cells).toHaveAttribute("data-drawn", "outlines", { timeout: 20_000 });
  const picked = await clickUntilPicked(page, stage, cells);
  expect(picked).toMatch(new RegExp(`^${samSet}:\\d+$`));
  const card = page.getByTestId("picked-cell");
  await expect(page.getByTestId("picked-cell-id")).toHaveText(picked);
  await expect(page.getByTestId("picked-cell-type")).not.toHaveText("");
  await expectShape(card.getByTestId("picked-cell-outline"));
  await expectTaskNote(card);
});

test("picking an AI region outside a task shows its facts, the sentence and the button, and no edit control", async ({
  page,
}) => {
  await page.goto(`/projects/${p07}/slides/${a1}?as=DH`);
  await ready(page);
  const regions = page.locator(`[data-testid="result-set-regions"][data-set="${samSet}"]`);
  await expect(regions).toHaveAttribute("data-regions", "2", { timeout: 20_000 });
  const outline = await page.evaluate(async (set) => {
    const response = await fetch(`/api/result-sets/${set}/regions`, { credentials: "same-origin" });
    const body = (await response.json()) as { regions: { outline: number[] }[] };
    return body.regions[0]?.outline;
  }, samSet);
  if (outline === undefined) throw new Error("the fake set has no region");
  let sumX = 0;
  let sumY = 0;
  const count = outline.length / 2;
  for (let at = 0; at < count; at += 1) {
    sumX += outline[at * 2] ?? 0;
    sumY += outline[at * 2 + 1] ?? 0;
  }
  const host = page.getByTestId("slide-host");
  const [cx, cy, zoom] = ((await host.getAttribute("data-camera")) ?? "0,0,0")
    .split(",")
    .map(Number);
  const hostBox = await host.boundingBox();
  if (hostBox === null) throw new Error("the slide host is not on screen");
  const scale = 2 ** (zoom ?? 0);
  await page.mouse.click(
    hostBox.x + hostBox.width / 2 + (sumX / count - (cx ?? 0)) * scale,
    hostBox.y + hostBox.height / 2 + (sumY / count - (cy ?? 0)) * scale,
  );
  await expect(regions).not.toHaveAttribute("data-picked", "");
  const card = page
    .getByTestId("inspector-objects")
    .locator(`[data-testid="picked-region"][data-region^="${samSet}"]`);
  await expect(card).toBeVisible();
  await expect(card.getByTestId("picked-region-type")).not.toHaveText("");
  await expectShape(card.getByTestId("picked-region-outline"));
  await expectTaskNote(card);
});

test("inside an annotate task the picked cell keeps its edit controls and offers no Start a task button", async ({
  page,
}) => {
  await page.goto(`/projects/${p07}/slides/${tumor044}?task=${annotateTask}&as=DH`);
  const stage = await ready(page);
  const cells = page.getByTestId("result-set-cells").first();
  await expect(cells).toHaveAttribute("data-drawn", "outlines", { timeout: 20_000 });
  const picked = await clickUntilPicked(page, stage, cells);
  expect(picked).not.toBe("");
  const card = page.getByTestId("picked-cell");
  await expect(card.getByTestId("picked-cell-class").first()).toBeVisible();
  await expect(card.getByTestId("picked-in-task-note")).toHaveCount(0);
  await expect(page.getByTestId("start-task-with-slide")).toHaveCount(0);
});
