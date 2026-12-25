import { expect, type Locator, type Page, test } from "./a11y.ts";

const minimap = (page: Page) => page.locator('[data-slot="smart-minimap"]');
const viewportOf = (page: Page) => minimap(page).locator('[data-slot="map-viewport"]');

async function openScene(page: Page, name: string) {
  await page.goto("/prototype");
  const link = page.getByRole("list", { name: "Screens" }).getByRole("link", { name, exact: true });
  await page.goto((await link.getAttribute("href")) ?? "");
  await expect(page.getByTestId("full-viewer")).toBeVisible();
}

async function settledBox(target: Locator) {
  let previous = await target.boundingBox();
  await expect
    .poll(async () => {
      const now = await target.boundingBox();
      const same = JSON.stringify(now) === JSON.stringify(previous);
      previous = now;
      return same;
    })
    .toBe(true);
  if (previous === null) throw new Error("the viewport rectangle has no box");
  return previous;
}

async function drag(page: Page, target: Locator) {
  await page.bringToFront();
  const box = await settledBox(target);
  const map = await minimap(page).boundingBox();
  if (map === null) throw new Error("the minimap has no box");
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  const towardsCentre = (at: number, start: number, length: number) =>
    at < start + length / 2 ? 1 : -1;
  await page.mouse.move(
    x + 24 * towardsCentre(x, map.x, map.width),
    y + 16 * towardsCentre(y, map.y, map.height),
    { steps: 4 },
  );
  await page.mouse.up();
  return box;
}

test("the second window follows the main camera and moves it back", async ({ context }) => {
  const main = await context.newPage();
  await openScene(main, "Full viewer, one object · An open region, T5");
  const [, project = "", slide = ""] =
    /\/projects\/([^/]+)\/slides\/([^/?]+)/.exec(new URL(main.url()).pathname) ?? [];
  const second = await context.newPage();
  await second.goto(`/popout?kind=minimap&project=${project}&slide=${slide}`);
  await expect(second.getByTestId("popout-status")).toHaveAttribute("data-following", "true");
  await expect(viewportOf(second)).toBeVisible();

  const mainBefore = await settledBox(viewportOf(main));
  const secondBefore = await drag(second, viewportOf(second));
  await expect.poll(async () => (await viewportOf(main).boundingBox())?.x).not.toBe(mainBefore.x);
  await expect
    .poll(async () => (await viewportOf(second).boundingBox())?.x)
    .not.toBe(secondBefore.x);

  const secondMid = await settledBox(viewportOf(second));
  await drag(main, viewportOf(main));
  await expect.poll(async () => (await viewportOf(second).boundingBox())?.x).not.toBe(secondMid.x);
});
