import { expect, type Page, test } from "./a11y.ts";
import { liveProject, liveSlide, openLiveObjects } from "./live-viewer.ts";

const openDisplay = (page: Page) => page.getByRole("tab", { name: "Display" }).click();

test("a class of a result is hidden with its switch or its keys without fetching again", async ({
  page,
}) => {
  const sam = '[data-set="00000000-0000-4000-8006-000000000002"]';
  const cells = page.locator(`[data-testid="result-set-cells"]${sam}`);
  const drawn = async () => Number(await cells.getAttribute("data-cells"));
  const asked: string[] = [];
  await page.goto(`/projects/${liveProject}/slides/${liveSlide}?as=DH`);
  await expect(cells).toHaveAttribute("data-drawn", "outlines", { timeout: 30_000 });
  await openDisplay(page);
  const row = page.locator(`[data-testid="class-legend"]${sam} [data-class="Neoplastic"]`);
  await expect(row).toContainText(/\d/);
  const toggle = row.getByRole("switch", { name: "Show Neoplastic" });
  await expect(toggle).toBeChecked();
  const all = await drawn();
  page.on("request", (request) => {
    if (/cell-chunks|cell-summary|result-sets/.test(request.url())) asked.push(request.url());
  });

  await toggle.click();
  await expect(toggle).not.toBeChecked();
  await expect.poll(drawn).toBeLessThan(all);
  const other = await drawn();
  expect(other).toBeGreaterThan(0);

  const digit = /(\d)\D*$/.exec((await row.locator("kbd").textContent()) ?? "")?.[1] ?? "";
  await page.getByRole("tab", { name: "Objects" }).click();
  await page.keyboard.press("Shift+W");
  await page.keyboard.press(digit);
  await expect.poll(drawn).toBe(all);
  await page.keyboard.press("Shift+W");
  await page.keyboard.press(digit);
  await expect.poll(drawn).toBe(other);
  expect(asked).toEqual([]);
});

test("hiding a class in a review takes it off the slide and leaves every count", async ({
  page,
}) => {
  await openLiveObjects(page, "&object=T1");
  const outlines = page.getByTestId("review-object-outlines");
  const total = await page.getByRole("tab", { name: /Objects/ }).textContent();
  await openDisplay(page);
  const switches = page.getByTestId("stage-display").locator('[data-slot="class-visibility"]');
  const tumor = switches.locator('[data-class="Tumor"]');
  const count = Number(await tumor.locator("b").textContent());
  expect(count).toBeGreaterThan(1);
  const before = Number(await outlines.getAttribute("data-objects"));
  await expect(page.locator('[data-testid="region-tag"][data-object="T3"]')).toBeAttached();
  await tumor.getByRole("switch").click();
  await expect
    .poll(async () => Number(await outlines.getAttribute("data-objects")))
    .toBeLessThan(before);
  await expect(outlines).toHaveAttribute("data-hidden", /\bT3\b/);
  await expect(outlines).not.toHaveAttribute("data-hidden", /\bT1\b/);
  await expect(page.locator('[data-testid="region-tag"][data-object="T3"]')).toHaveCount(0);
  await expect(tumor.locator("b")).toHaveText(String(count));
  await expect(page.getByRole("tab", { name: /Objects/ })).toHaveText(total ?? "");
});

test("Your review hides the areas you added and brings them back", async ({ page }) => {
  await openLiveObjects(page);
  const added = page.locator('[data-testid="region-tag"][data-object^="T6"]');
  await expect(added).toBeAttached();
  await openDisplay(page);
  const mine = page.getByRole("switch", { name: "Show Your review" });
  await expect(mine).toBeChecked();
  await mine.click();
  await expect(added).toHaveCount(0);
  await expect(page.locator('[data-testid="region-tag"][data-object="T3"]')).toBeAttached();
  await mine.click();
  await expect(added).toBeAttached();
});

test("an annotate task hides one class of its objects and brings it back", async ({ page }) => {
  await page.goto(
    `/projects/${liveProject}/slides/00000000-0000-4000-8005-000000000005?task=00000000-0000-4000-8007-000000000021&as=DH`,
  );
  const layer = page.getByTestId("ai-layer");
  await expect(layer).toHaveAttribute("data-objects", /^[1-9]/, { timeout: 40_000 });
  const all = Number(await layer.getAttribute("data-objects"));
  const name = await page
    .getByTestId("class-count")
    .filter({ hasNotText: /\D0$/ })
    .first()
    .evaluate((row) => row.childNodes[1]?.textContent ?? "");
  await openDisplay(page);
  const toggle = page.getByRole("switch", { name: `Show ${name}`, exact: true });
  await toggle.click();
  await expect.poll(async () => Number(await layer.getAttribute("data-objects"))).toBeLessThan(all);
  await toggle.click();
  await expect(layer).toHaveAttribute("data-objects", String(all));
});

test("a class switch hides a shape drawn by hand in an annotate task", async ({ page }) => {
  await page.goto(
    `/projects/${liveProject}/slides/00000000-0000-4000-8005-000000000014?task=00000000-0000-4000-8007-000000000021&tab=objects&as=DH`,
  );
  const stage = page.getByTestId("slide-stage");
  await expect(stage).toHaveAttribute("data-state", "ready", { timeout: 30_000 });
  await expect(stage).toHaveAttribute("data-annotations", "loaded");
  await expect(stage).toHaveAttribute("data-layer", "shared");
  const box = (await stage.boundingBox()) ?? { x: 0, y: 0 };
  await page.keyboard.press("r");
  await page.mouse.move(box.x + 420, box.y + 250);
  await page.mouse.down();
  await page.mouse.move(box.x + 620, box.y + 430, { steps: 4 });
  await page.mouse.up();
  const shape = page.getByTestId("polygon-shape");
  await expect(shape).toHaveCount(1);
  await expect(stage).toHaveAttribute("data-save-state", "saved");
  await openDisplay(page);
  const row = page.locator('[data-slot="class-visibility"] [data-class="Tumor cell"]');
  await expect(row.locator("b")).toHaveText("1");
  const toggle = row.getByRole("switch");
  await toggle.click();
  await expect(toggle).not.toBeChecked();
  await page.keyboard.press("Escape");
  await expect(shape).toHaveCount(0);
  await expect(row.locator("b")).toHaveText("1");
  await toggle.click();
  await expect(shape).toHaveCount(1);
  await expect(stage).toHaveAttribute("data-unsaved", "0");
});
