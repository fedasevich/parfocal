import { expect, type Page } from "./a11y.ts";

export const projectId = "00000000-0000-4000-8003-000000000007";
export const slideId = "00000000-0000-4000-8005-000000000001";
export const setId = "00000000-0000-4000-8006-000000000002";
export const togetherTask = "00000000-0000-4000-8007-000000000031";
export const ownTask = "00000000-0000-4000-8007-000000000032";
export const finishedTask = "00000000-0000-4000-8007-000000000033";

export const line = (page: Page) => page.getByTestId("count-line");
export const rail = (page: Page) => page.getByTestId("count-rail");
export const guide = (page: Page) => page.getByTestId("count-guide");
export const card = (page: Page) => page.getByTestId("count-cell");
export const drawnCells = (page: Page) => page.getByTestId("count-cells");
export const save = (page: Page) => page.getByTestId("count-rail");
export const stateBar = (page: Page) => page.getByTestId("count-state-bar");
export const stateButton = (page: Page, name: string) =>
  stateBar(page).getByRole("button", { name: new RegExp(`^${name}`) });
export const undefinedList = (page: Page) => page.getByTestId("count-cells-grid");
export const topSubmit = (page: Page) => page.getByTestId("top-submit");
export const share = (page: Page) => page.getByTestId("count-share");
export const railButton = (page: Page, name: string) =>
  rail(page).getByRole("button", { name: new RegExp(`^${name} \\(`) });

export async function openStage(page: Page, search: string) {
  await page.goto(`/projects/${projectId}/slides/${slideId}?${search}`);
  await expect(page.getByTestId("slide-stage")).toHaveAttribute("data-state", "ready", {
    timeout: 40_000,
  });
}

export async function openCount(page: Page, task = togetherTask, as = "LM") {
  await openStage(page, `task=${task}&mode=count&as=${as}`);
  const measure = page.getByRole("button", { name: "Measure the stain" });
  await expect(measure.or(share(page))).toBeVisible({ timeout: 20_000 });
  if (await measure.isVisible()) await measure.click();
  await expect(share(page)).toBeVisible({ timeout: 20_000 });
}

export const amount = async (page: Page, group: string) =>
  Number(await page.getByTestId(`count-${group}`).getAttribute("data-cells"));

export const expectAmount = (page: Page, group: string, cells: number) =>
  expect(page.getByTestId(`count-${group}`)).toHaveAttribute("data-cells", String(cells));

export type Spot = { readonly x: number; readonly y: number };

export async function stageBox(page: Page) {
  const box = await page.getByTestId("slide-stage").boundingBox();
  if (box === null) throw new Error("The slide is not on screen");
  return box;
}

export async function pickedSpot(page: Page): Promise<Spot> {
  const cells = drawnCells(page);
  await expect(cells).toHaveAttribute("data-drawn", "outlines", { timeout: 15_000 });
  let last = "";
  await expect
    .poll(
      async () => {
        const at = (await cells.getAttribute("data-picked-at")) ?? "";
        const still = at !== "" && at === last;
        last = at;
        return still;
      },
      { intervals: [250] },
    )
    .toBe(true);
  const [x = 0, y = 0] = last.split(",").map(Number);
  const box = await stageBox(page);
  return { x: box.x + x, y: box.y + y };
}

export async function walkToCell(page: Page) {
  await page.keyboard.press("j");
  await expect(card(page)).toBeVisible();
  const spot = await pickedSpot(page);
  const cell = Number(await drawnCells(page).getAttribute("data-picked"));
  return { spot, cell };
}

export async function drag(page: Page, path: readonly Spot[]) {
  const [start = { x: 0, y: 0 }, ...rest] = path;
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  for (const point of rest) await page.mouse.move(point.x, point.y, { steps: 6 });
  await page.mouse.up();
}

export const around = ({ x, y }: Spot, wide: number, high = wide): Spot[] => [
  { x: x - wide, y: y - high },
  { x: x + wide, y: y - high },
  { x: x + wide, y: y + high },
  { x: x - wide, y: y + high },
  { x: x - wide, y: y - high + 6 },
];

export const refuseNextSaves = (page: Page, how: "stale" | "failed" | null) =>
  page.evaluate((next) => {
    if (next === null) sessionStorage.removeItem("parfocal.fake.count-refusal");
    else sessionStorage.setItem("parfocal.fake.count-refusal", next);
  }, how);
