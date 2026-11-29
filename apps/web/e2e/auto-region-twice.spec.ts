import { expect, type Page, test } from "./a11y.ts";
import { switchToAnnotate } from "./annotate-switch.ts";
import { pickOutlineModel } from "./outline-model.ts";

const p07 = "00000000-0000-4000-8003-000000000007";

async function openAuto(page: Page, model: "Best" | "Good") {
  await page.goto(`/projects/${p07}?tab=slides&best=slow`);
  await page
    .getByTestId("slide-row")
    .filter({ hasText: "tumor_044" })
    .getByRole("button", { name: "Open" })
    .click();
  const stage = page.getByTestId("slide-stage");
  await expect(stage).toHaveAttribute("data-state", "ready", { timeout: 15_000 });
  await switchToAnnotate(page);
  await expect(stage).toHaveAttribute("data-annotations", "loaded");
  await page.keyboard.press("u");
  await expect(stage).toHaveAttribute("data-tool", "auto");
  await pickOutlineModel(page, model);
  const box = (await stage.boundingBox()) ?? { x: 0, y: 0, width: 800, height: 600 };
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

async function dragBox(page: Page, centre: { x: number; y: number }, size: number) {
  await page.mouse.move(centre.x - size, centre.y - size);
  await page.mouse.down();
  await page.mouse.move(centre.x, centre.y, { steps: 4 });
  await page.mouse.move(centre.x + size, centre.y + size, { steps: 4 });
  await page.mouse.up();
}

const cases = [
  { model: "Best", reduced: false },
  { model: "Best", reduced: true },
  { model: "Good", reduced: false },
  { model: "Good", reduced: true },
] as const;

for (const { model, reduced } of cases) {
  const title = `${model} ${reduced ? "under reduced motion" : "with full motion"}`;
  test(`two regions drawn one after the other each get proposals with ${title}`, async ({
    page,
  }) => {
    test.slow();
    if (reduced) await page.emulateMedia({ reducedMotion: "reduce" });
    const centre = await openAuto(page, model);
    for (const size of [280, 200]) {
      await dragBox(page, centre, size);
      await expect(page.getByTestId("proposal-layer")).toBeVisible({ timeout: 90_000 });
      await expect(page.getByTestId("auto-layer")).toHaveAttribute("data-running", "false");
      await expect(page.getByTestId("auto-status")).toHaveCount(0);
      await expect(page.getByTestId("auto-outline")).toHaveCount(0);
      const found = await page.getByTestId("context-bar").getAttribute("data-proposals");
      expect(Number(found)).toBeGreaterThan(0);
    }
    await page.getByTestId("proposal-discard").click();
    await expect(page.getByTestId("proposal-layer")).toHaveCount(0);
  });
}
