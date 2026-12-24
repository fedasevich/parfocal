import { expect, type Page, test } from "./a11y.ts";

const p07 = "00000000-0000-4000-8003-000000000007";
const a1 = "00000000-0000-4000-8005-000000000001";
const rt14 = "00000000-0000-4000-8007-000000000014";

test.use({ viewport: { width: 1440, height: 900 } });

type Counted = { renders: number; stop: () => void };

async function openSlide(page: Page) {
  await page.goto(`/projects/${p07}/slides/${a1}?task=${rt14}&as=LM`);
  const stage = page.getByTestId("slide-stage");
  await expect(stage).toHaveAttribute("data-state", "ready", { timeout: 20_000 });
  await expect(stage).toHaveAttribute("data-coverage", "loaded");
  return stage;
}

async function countStageRenders(page: Page) {
  await page.evaluate(() => {
    const node = document.querySelector('[data-testid="slide-stage"]') as HTMLElement & {
      [key: string]: unknown;
    };
    const key = Object.keys(node).find((name) => name.startsWith("__reactProps$")) ?? "";
    let props = node[key];
    let on = true;
    const counted = { renders: 0, stop: () => (on = false) };
    const look = () => {
      if (node[key] !== props) counted.renders += 1;
      props = node[key];
      if (on) requestAnimationFrame(look);
    };
    look();
    Object.assign(window, { counted });
  });
  return () =>
    page.evaluate(() => {
      const { renders, stop } = (window as unknown as { counted: Counted }).counted;
      stop();
      return { renders };
    });
}

async function openUnseenSlide(page: Page) {
  await page.setViewportSize({ width: 320, height: 560 });
  await page.goto(`/projects/${p07}?tab=slides`);
  await page
    .getByTestId("slide-row")
    .filter({ hasText: "tumor_052" })
    .getByTestId("slide-link")
    .click();
  const stage = page.getByTestId("slide-stage");
  await expect(stage).toHaveAttribute("data-state", "ready", { timeout: 20_000 });
  await expect(stage).toHaveAttribute("data-coverage", "loaded");
  await expect(stage).toHaveAttribute("data-coverage-basis", "tissue");
  return stage;
}

const panAcross = (page: Page) =>
  page.evaluate(async () => {
    const { jumpTo } = (
      window as unknown as { __parfocal: { jumpTo: (to: object) => Promise<number> } }
    ).__parfocal;
    for (let step = 0; step <= 60; step += 1) {
      void jumpTo({ x: 100 + step * 14, y: 380, magnification: 40 });
      await new Promise((next) => requestAnimationFrame(next));
    }
  });

test("the whole slide peek follows the seen cells while it is open", async ({ page }) => {
  test.setTimeout(60_000);
  const stage = await openUnseenSlide(page);
  await page.keyboard.press("z");
  const cells = page.getByTestId("viewed-peek").locator("[data-slot=viewed-cells]");
  await expect(cells).toHaveAttribute("data-cells", "0");
  await panAcross(page);
  await expect
    .poll(async () => Number(await stage.getAttribute("data-coverage-seen")))
    .toBeGreaterThan(0);
  await expect(cells).toHaveAttribute(
    "data-cells",
    (await stage.getAttribute("data-coverage-seen")) ?? "",
  );
});

test("a brightness step does not draw the whole stage again", async ({ page }) => {
  test.setTimeout(60_000);
  await openSlide(page);
  await page.waitForTimeout(1500);
  const read = await countStageRenders(page);
  for (let step = 0; step < 5; step += 1) {
    await page.keyboard.press("Alt+ArrowDown");
    await page.waitForTimeout(60);
  }
  const counted = await read();
  await expect(page.getByRole("button", { name: /^Slide brightness 50%/ })).toBeAttached();
  expect(counted.renders).toBeLessThanOrEqual(1);
});
