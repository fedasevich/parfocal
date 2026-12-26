import { readFileSync } from "node:fs";
import { decodePng, type Frame } from "@parfocal/golden-images";
import { expect, type Page, test } from "./a11y.ts";
import { askBlind } from "./blind-task.ts";

const p07 = "00000000-0000-4000-8003-000000000007";
const slideId = "00000000-0000-4000-8005-000000000005";
const reviewSlide = "00000000-0000-4000-8005-000000000001";
const reviewTask = "00000000-0000-4000-8007-000000000014";

async function ready(page: Page, address: string) {
  await page.goto(address);
  await expect(page.getByTestId("slide-stage")).toHaveAttribute("data-state", "ready", {
    timeout: 20_000,
  });
}

async function saved(page: Page, press: () => Promise<void>) {
  const download = page.waitForEvent("download");
  await press();
  const file = await download;
  const bytes = readFileSync(await file.path());
  return { name: file.suggestedFilename(), bytes, picture: decodePng(bytes) };
}

function chunkNames(bytes: Buffer): string[] {
  const names: string[] = [];
  let at = 8;
  while (at + 8 <= bytes.length) {
    names.push(bytes.toString("latin1", at + 4, at + 8));
    at += 12 + bytes.readUInt32BE(at);
  }
  return [...new Set(names)];
}

async function stageShot(page: Page) {
  await page.addStyleTag({
    content: `[data-testid="slide-stage"] > :not([data-testid="slide-host"]):not([data-in-picture]):not([data-testid="slide-checker"]), [data-testid="slide-stage"] > :not([data-testid="slide-host"]):not([data-in-picture]):not([data-testid="slide-checker"]) * { visibility: hidden !important; }`,
  });
  const box = await page.getByTestId("slide-checker").boundingBox();
  if (box === null) throw new Error("No slide");
  const x = Math.ceil(box.x);
  const y = Math.ceil(box.y);
  const width = Math.floor(box.x + box.width) - x;
  const height = Math.floor(box.y + box.height) - y;
  return decodePng(await page.screenshot({ clip: { x, y, width, height } }));
}

function farPixels(a: Frame, b: Frame, share: { top: number; bottom: number }): number {
  let far = 0;
  let checked = 0;
  for (let y = Math.round(a.height * share.top); y < a.height * share.bottom; y += 1) {
    for (let x = 4; x < a.width - 4; x += 1) {
      const at = (y * a.width + x) * 4;
      checked += 1;
      if ([0, 1, 2].some((c) => Math.abs((a.data[at + c] ?? 0) - (b.data[at + c] ?? 0)) > 40)) {
        far += 1;
      }
    }
  }
  return far / checked;
}

test("the saved picture is the view with its outlines, a scale bar and no name", async ({
  page,
}) => {
  await page.addInitScript(() => localStorage.setItem("parfocal.slide-contrast", "130"));
  await ready(page, `/projects/${p07}/slides/${slideId}`);
  await page.waitForTimeout(500);
  const { name, bytes, picture } = await saved(page, () =>
    page.getByTestId("save-picture").click(),
  );
  await expect(page.getByText(`Saved ${name}`)).toBeVisible();
  expect(name).toMatch(/^parfocal-view-\d{4}-\d{2}-\d{2}-\d{6}\.png$/);
  expect(chunkNames(bytes).filter((chunk) => /tEXt|iTXt|zTXt|eXIf/.test(chunk))).toEqual([]);
  expect(bytes.includes("tumor_044")).toBe(false);
  const shown = await stageShot(page);
  expect([picture.width, picture.height]).toEqual([shown.width, shown.height]);
  expect(farPixels(shown, picture, { top: 0, bottom: 0.85 })).toBeLessThan(0.005);

  const greys = (y: number) =>
    Array.from({ length: picture.width }, (_, x) => (y * picture.width + x) * 4).filter(
      (at) =>
        Math.abs((picture.data[at] ?? 0) - (picture.data[at + 1] ?? 0)) < 4 &&
        Math.abs((picture.data[at] ?? 0) - (picture.data[at + 2] ?? 0)) < 4,
    ).length;
  expect(greys(0)).toBeLessThan(picture.width * 0.2);
  expect(greys(picture.height - 1)).toBeLessThan(picture.width * 0.2);

  const row = picture.height - 16 - 42 + 10 + 5;
  let run = 0;
  for (let x = 26; x < picture.width; x += 1) {
    const at = (row * picture.width + x) * 4;
    if ((picture.data[at] ?? 0) < 200) break;
    run += 1;
  }
  const camera = await page.getByTestId("slide-host").getAttribute("data-camera");
  const zoom = Number(camera?.split(",")[2]);
  const microns = (run / 2 ** zoom) * 0.5;
  const nice = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000];
  const nearest = nice.reduce((a, b) => (Math.abs(b - microns) < Math.abs(a - microns) ? b : a));
  expect(run).toBeGreaterThan(40);
  expect(Math.abs(microns - nearest) / nearest).toBeLessThan(0.03);
});

test("an outline drawn by hand is in the picture", async ({ page }) => {
  await ready(page, `/projects/${p07}/slides/${slideId}?mode=annotate`);
  const host = await page.getByTestId("slide-host").boundingBox();
  if (host === null) throw new Error("No stage");
  await page.keyboard.press("r");
  await expect(page.getByTestId("slide-stage")).toHaveAttribute("data-tool", "rectangle");
  await page.mouse.move(host.x + 300, host.y + 200);
  await page.mouse.down();
  await page.mouse.move(host.x + 460, host.y + 320, { steps: 5 });
  await page.mouse.up();
  await expect(page.getByTestId("polygon-shape").first()).toBeAttached();
  await page.keyboard.press("Escape");
  await page.mouse.move(host.x + 5, host.y + 5);
  const { picture } = await saved(page, async () => {
    await page.getByTestId("export-menu").click();
    await page.getByTestId("export-picture").click();
  });
  const shown = await stageShot(page);
  expect(farPixels(shown, picture, { top: 0, bottom: 0.85 })).toBeLessThan(0.005);
  await page.addStyleTag({
    content: '[data-testid="polygon-layer"] { visibility: hidden !important; }',
  });
  const without = await stageShot(page);
  expect(farPixels(without, picture, { top: 0, bottom: 0.85 })).toBeGreaterThan(0.0005);
});

test("in a blind task the picture holds only what the reviewer sees", async ({ page }) => {
  await askBlind(page);
  await ready(page, `/projects/${p07}/slides/${reviewSlide}?task=${reviewTask}&mode=review`);
  await page.waitForTimeout(500);
  const { name, picture } = await saved(page, () => page.getByTestId("save-picture").click());
  expect(name).not.toMatch(/RT|tumor|slide_/i);
  const shown = await stageShot(page);
  expect(farPixels(shown, picture, { top: 0, bottom: 0.85 })).toBeLessThan(0.005);
});
