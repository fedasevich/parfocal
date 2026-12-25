import { expect, type Page, test } from "./a11y.ts";
import { switchToAnnotate } from "./annotate-switch.ts";

test.use({ viewport: { width: 1440, height: 900 } });

const p07 = "00000000-0000-4000-8003-000000000007";
const a1 = "00000000-0000-4000-8005-000000000001";
const sam = '[data-set="00000000-0000-4000-8006-000000000002"]';

async function openDisplay(page: Page) {
  await page.goto(`/projects/${p07}/slides/${a1}?as=DH`);
  await expect(page.getByTestId("slide-stage")).toHaveAttribute("data-state", "ready", {
    timeout: 30_000,
  });
  await page.getByTestId("stage-inspector").getByRole("tab", { name: "Display" }).click();
  const panel = page.getByTestId("stage-display");
  await expect(panel).toBeVisible();
  return panel;
}

async function slideTo(page: Page, name: string, percent: number) {
  const slider = page.getByRole("slider", { name });
  await slider.focus();
  await page.keyboard.press("End");
  for (let step = 100; step > percent; step -= 10) await page.keyboard.press("ArrowLeft");
  await expect(slider).toHaveAttribute("aria-valuenow", String(percent));
}

test("a slide without a task shows headed groups in its Display tab", async ({ page }) => {
  test.setTimeout(90_000);
  const panel = await openDisplay(page);
  for (const heading of ["Result sets", "Maps on this view", "How things look"]) {
    await expect(panel.getByRole("heading", { name: heading })).toBeVisible();
  }
  const card = page.locator(`[data-testid="result-set-card"]${sam}`);
  await expect(card.getByRole("switch").first()).toBeChecked();
  await expect(card.getByTestId("class-legend")).toBeVisible();
  await expect(card.getByRole("slider")).toBeVisible();
  await expect(page.getByRole("button", { name: "Colour tumor in this view" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Brush your own map" })).toBeVisible();
  await expect(panel.getByText("Order", { exact: true })).toHaveCount(0);
  await expect(page.getByTestId("display-look")).toBeVisible();
});

test("object and result set opacity change the drawing without a task and stay after a reload", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await openDisplay(page);
  const cells = page.locator(`[data-testid="result-set-cells"]${sam}`);
  const regions = page.locator(`[data-testid="result-set-regions"]${sam}`);
  await expect(cells).toHaveAttribute("data-opacity", "100", { timeout: 15_000 });

  await slideTo(page, "Opacity of PathoSAM + HoVer-NeXt", 30);
  await expect(cells).toHaveAttribute("data-opacity", "30");
  await expect(regions).toHaveAttribute("data-opacity", "30");

  await slideTo(page, "Object opacity", 40);
  await expect(page.getByTestId("look-object-opacity")).toHaveText("40%");
  await expect(cells).toHaveAttribute("data-opacity", "12");
  await expect(regions).toHaveAttribute("data-opacity", "12");

  await slideTo(page, "Heatmap opacity", 50);
  await expect(page.getByTestId("look-heatmap-opacity")).toHaveText("50%");

  await page.reload();
  await expect(page.getByTestId("slide-stage")).toHaveAttribute("data-state", "ready", {
    timeout: 30_000,
  });
  await page.getByTestId("stage-inspector").getByRole("tab", { name: "Display" }).click();
  await expect(cells).toHaveAttribute("data-opacity", "12", { timeout: 15_000 });
  await expect(
    page.locator(`[data-testid="result-set-card"]${sam}`).getByTestId("result-set-opacity"),
  ).toHaveText("30%");
  await expect(page.getByTestId("look-object-opacity")).toHaveText("40%");
  await expect(page.getByTestId("look-heatmap-opacity")).toHaveText("50%");

  const stage = page.getByTestId("slide-stage");
  await switchToAnnotate(page);
  await expect(stage).toHaveAttribute("data-annotations", "loaded");
  const box = (await stage.boundingBox()) ?? { x: 0, y: 0 };
  await page.keyboard.press("r");
  await page.mouse.move(box.x + 300, box.y + 250);
  await page.mouse.down();
  await page.mouse.move(box.x + 460, box.y + 330, { steps: 5 });
  await page.mouse.up();
  const drawn = page.getByTestId("polygon-shape");
  await expect(drawn).toHaveCount(1);
  await expect(drawn).toHaveAttribute("data-opacity", "0.4");
});

test("object opacity at 0% hides the result set outlines without a task", async ({ page }) => {
  test.setTimeout(90_000);
  await openDisplay(page);
  const cells = page.locator(`[data-testid="result-set-cells"]${sam}`);
  const regions = page.locator(`[data-testid="result-set-regions"]${sam}`);
  await expect(cells).toHaveAttribute("data-opacity", "100", { timeout: 15_000 });

  await slideTo(page, "Object opacity", 0);
  await expect(page.getByTestId("look-object-opacity")).toHaveText("0%");
  await expect(cells).toHaveAttribute("data-opacity", "0");
  await expect(regions).toHaveAttribute("data-opacity", "0");

  await slideTo(page, "Object opacity", 50);
  await expect(cells).toHaveAttribute("data-opacity", "50");
});
