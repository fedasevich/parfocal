import { expect, type Page, test } from "./a11y.ts";

const p07 = "00000000-0000-4000-8003-000000000007";
const a1 = "00000000-0000-4000-8005-000000000001";
const pathoSam = "00000000-0000-4000-8006-000000000002";

test.use({ viewport: { width: 1440, height: 900 } });

async function openCount(page: Page) {
  await page.goto(`/projects/${p07}/slides/${a1}?set=${pathoSam}&as=DH`);
  await expect(page.getByTestId("slide-stage")).toHaveAttribute("data-state", "ready", {
    timeout: 40_000,
  });
  const cells = page.locator(`[data-testid="result-set-cells"][data-set="${pathoSam}"]`);
  await expect(cells).toHaveAttribute("data-drawn", "outlines", { timeout: 20_000 });
  const panel = page.getByTestId("stain-panel");
  await panel.getByRole("button", { name: /^Count stained cells in / }).click();
  return panel;
}

const cells = async (page: Page, state: string) =>
  Number(((await page.getByTestId(`stain-${state}`).textContent()) ?? "").replaceAll(",", ""));

test("stained cells are measured once, then the cutoff recounts them at once and is kept", async ({
  page,
}) => {
  test.setTimeout(90_000);
  await page.route("**/api/result-sets/*/stain/count", async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 300));
    await route.fallback();
  });
  const panel = await openCount(page);
  await panel.getByRole("button", { name: "Measure the stain" }).click();
  await expect(panel.getByTestId("stain-histogram")).toBeVisible({ timeout: 15_000 });
  await expect(panel.getByTestId("stain-cutoff")).toHaveText("0.20");
  const before = await cells(page, "positive");
  expect(before + (await cells(page, "negative")) + (await cells(page, "undefined"))).toBe(900);

  const cutoff = panel.getByRole("slider", { name: "Positive from this darkness" });
  await cutoff.focus();
  for (let press = 0; press < 5; press += 1) await page.keyboard.press("PageUp");
  await expect(panel.getByTestId("stain-cutoff")).toHaveText("0.45");
  const after = await cells(page, "positive");
  expect(after).toBeLessThan(before);

  await expect(panel.getByRole("button", { name: "Undo cutoff" })).toBeEnabled();
  await page.reload();
  const again = await openCount(page);
  await expect(again.getByTestId("stain-cutoff")).toHaveText("0.45");
  expect(await cells(page, "positive")).toBe(after);
});

test("the cutoff follows the mouse, can be undone and stops moving when locked", async ({
  page,
}) => {
  test.setTimeout(90_000);
  const panel = await openCount(page);
  await panel.getByRole("button", { name: "Measure the stain" }).click();
  const cutoff = panel.getByRole("slider", { name: "Positive from this darkness" });
  await expect(cutoff).toBeVisible({ timeout: 15_000 });
  const box = await cutoff.boundingBox();
  if (box === null) throw new Error("The cutoff is not on screen");
  const middle = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  await page.mouse.move(middle.x, middle.y);
  await page.mouse.down();
  await page.mouse.move(middle.x + 60, middle.y, { steps: 6 });
  await expect(panel.getByTestId("stain-cutoff")).not.toHaveText("0.20");
  await page.mouse.up();
  await panel.getByRole("button", { name: "Undo cutoff" }).click();
  await expect(panel.getByTestId("stain-cutoff")).toHaveText("0.20");
  await panel.getByRole("button", { name: "Raise Width of the undefined band" }).click();
  await expect(panel.getByRole("textbox", { name: "Width of the undefined band" })).toHaveValue(
    "0.04",
  );

  await panel.getByRole("button", { name: "Lock the count" }).click();
  await expect(panel.getByTestId("stain-locked")).toBeVisible();
  await expect(cutoff).toHaveAttribute("aria-disabled", "true");
  await panel.getByRole("button", { name: "Unlock the count" }).click();
  await expect(panel.getByTestId("stain-locked")).toBeHidden();
});

test("answering an undefined cell moves on to the next one", async ({ page }) => {
  test.setTimeout(90_000);
  const panel = await openCount(page);
  await panel.getByRole("button", { name: "Measure the stain" }).click();
  await expect(panel.getByTestId("stain-histogram")).toBeVisible({ timeout: 15_000 });
  for (let press = 0; press < 5; press += 1)
    await panel.getByRole("button", { name: "Raise Width of the undefined band" }).click();
  const open = await cells(page, "undefined");
  const positive = await cells(page, "positive");
  expect(open).toBeGreaterThan(2);

  await panel.getByRole("button", { name: "Next undefined cell" }).click();
  await expect(panel.getByTestId("stain-walk")).toContainText(`Undefined cell 1 of ${open}`);
  const first = await panel.getByTestId("stain-picked").locator("span").first().textContent();
  await panel
    .getByRole("group", { name: /^Set cell \d+ by hand$/ })
    .getByRole("button", { name: "Positive", exact: true })
    .click();
  await expect(panel.getByTestId("stain-undefined")).toHaveText(String(open - 1));
  await expect(panel.getByTestId("stain-positive")).toHaveText(String(positive + 1));
  await expect(panel.getByTestId("stain-walk")).toContainText(`Undefined cell 1 of ${open - 1}`);
  await expect(panel.getByTestId("stain-picked").locator("span").first()).not.toHaveText(
    first ?? "",
  );
});

test("a loop drawn on the slide sets every cell inside it and can be undone", async ({ page }) => {
  test.setTimeout(90_000);
  const panel = await openCount(page);
  await panel.getByRole("button", { name: "Measure the stain" }).click();
  await expect(panel.getByTestId("stain-histogram")).toBeVisible({ timeout: 15_000 });
  await expect(panel.getByTestId("stain-left-out")).toHaveCount(0);
  const positive = await cells(page, "positive");
  await panel.getByRole("button", { name: "Correct an area" }).click();
  await panel.getByTestId("stain-brush").getByRole("button", { name: "Left out" }).click();
  const box = await page.getByTestId("slide-stage").boundingBox();
  if (box === null) throw new Error("The slide is not on screen");
  const corners = [
    [0.25, 0.25],
    [0.6, 0.25],
    [0.6, 0.7],
    [0.25, 0.7],
  ].map(([x = 0, y = 0]) => ({ x: box.x + box.width * x, y: box.y + box.height * y }));
  const [start = { x: 0, y: 0 }, ...rest] = corners;
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  for (const corner of rest) await page.mouse.move(corner.x, corner.y, { steps: 8 });
  await expect(page.getByTestId("stain-loop").locator("path")).toHaveCount(2);
  await page.mouse.up();
  await expect(panel.getByTestId("stain-left-out")).toBeVisible();
  await expect(page.getByText(/^\d+ cells set to Left out$/)).toBeVisible();
  expect(await cells(page, "left-out")).toBeGreaterThan(5);
  expect(await cells(page, "positive")).toBeLessThan(positive);
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(panel.getByTestId("stain-positive")).toHaveText(String(positive));
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("stain-loop")).toHaveCount(0);
});

test("a class can be left out and a cell can give the brown of the slide", async ({ page }) => {
  test.setTimeout(90_000);
  const panel = await openCount(page);
  await panel.getByRole("button", { name: "Measure the stain" }).click();
  await expect(panel.getByTestId("stain-histogram")).toBeVisible({ timeout: 15_000 });
  const positive = await cells(page, "positive");
  await panel.getByText("Counting options").click();
  const options = panel.getByTestId("stain-options");
  const first = options
    .getByRole("group", { name: "Classes to count" })
    .getByRole("checkbox")
    .first();
  await first.click();
  await expect(panel.getByTestId("stain-left-out")).toBeVisible();
  expect(await cells(page, "positive")).toBeLessThan(positive);
  await first.click();
  await expect(panel.getByTestId("stain-positive")).toHaveText(String(positive));

  await panel.getByRole("button", { name: "Next undefined cell" }).click();
  await options.getByRole("button", { name: "Use as brown" }).click();
  await expect(options.getByRole("button", { name: "Use the standard colors" })).toBeVisible();
  await options.getByRole("button", { name: "Use the standard colors" }).click();
  await expect(panel.getByTestId("stain-positive")).toHaveText(String(positive));
});

test("positive cells can be graded with three cutoffs that never cross", async ({ page }) => {
  test.setTimeout(90_000);
  const panel = await openCount(page);
  await panel.getByRole("button", { name: "Measure the stain" }).click();
  await expect(panel.getByTestId("stain-histogram")).toBeVisible({ timeout: 15_000 });
  await panel.getByText("Counting options").click();
  const grading = panel.getByRole("checkbox", {
    name: "Grade positive cells as weak, moderate or strong",
  });
  await grading.click();
  await expect(panel.getByTestId("stain-from-weak")).toHaveText("0.20");
  await expect(panel.getByTestId("stain-from-moderate")).toHaveText("0.40");
  await expect(panel.getByTestId("stain-from-strong")).toHaveText("0.60");
  const grades = [
    await cells(page, "weak"),
    await cells(page, "moderate"),
    await cells(page, "strong"),
  ];
  const negative = await cells(page, "negative");
  const [weak = 0, moderate = 0, strong = 0] = grades;
  const counted = weak + moderate + strong + negative;
  expect(counted).toBe(900);
  await expect(panel.getByTestId("stain-h-score")).toHaveText(
    String(Math.round((100 * (weak + 2 * moderate + 3 * strong)) / counted)),
  );

  await panel.getByRole("slider", { name: "Weak from this darkness" }).focus();
  await page.keyboard.press("End");
  await expect(panel.getByTestId("stain-from-weak")).toHaveText("0.39");
  await expect(panel.getByTestId("stain-from-moderate")).toHaveText("0.40");

  await grading.click();
  await expect(panel.getByTestId("stain-cutoff")).toHaveText("0.39");
  await expect(panel.getByTestId("stain-h-score")).toHaveCount(0);
});
