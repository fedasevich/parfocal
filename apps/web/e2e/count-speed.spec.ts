import { expect, type Page, test } from "./a11y.ts";
import { amount, drag, drawnCells, openCount, save, stageBox } from "./counting.ts";

const cells = 300_000;
const longestBlock = 100;

test.skip(process.env.PARFOCAL_COUNT_SPEED === undefined, "measured by hand");
test.use({ viewport: { width: 1440, height: 900 } });
test.setTimeout(240_000);

type Watched = typeof globalThis & { blocks: number[] };

const quiet = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        const blocks = (globalThis as Watched).blocks;
        let last = blocks.length;
        let still = 0;
        const timer = setInterval(() => {
          still = blocks.length === last ? still + 1 : 0;
          last = blocks.length;
          if (still >= 10) {
            clearInterval(timer);
            resolve();
          }
        }, 100);
      }),
  );

const views = [
  { drawn: "dots", scale: 0.0547 },
  { drawn: "outlines", scale: 1 },
] as const;

for (const { drawn, scale } of views)
  test(`no step of counting 300,000 cells drawn as ${drawn} blocks the page for long`, async ({
    page,
  }) => {
    await page.addInitScript(
      (wanted) => {
        sessionStorage.setItem("parfocal.fake.cells", String(wanted.cells));
        sessionStorage.setItem("parfocal.fake.cell-scale", String(wanted.scale));
        const watched = globalThis as Watched;
        watched.blocks = [];
        new PerformanceObserver((list) => {
          for (const entry of list.getEntries()) watched.blocks.push(Math.round(entry.duration));
        }).observe({ type: "longtask", buffered: true });
      },
      { cells, scale },
    );
    const empty = {
      slide_label: "A1",
      pixel_size_known: true,
      revision: 1,
      locked: false,
      rules: {},
      set_by_hand: 0,
      inside: null,
      regions: [],
    };
    await page.route("**/count/table", (route) => route.fulfill({ json: empty }));
    await openCount(page);
    await expect(drawnCells(page)).toHaveAttribute("data-drawn", drawn);
    const box = await stageBox(page);
    const middle = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    const found: Record<string, number[]> = {};
    const step = async (name: string, act: () => Promise<unknown>) => {
      await quiet(page);
      await page.evaluate(() => {
        (globalThis as Watched).blocks.length = 0;
      });
      await act();
      await quiet(page);
      found[name] = await page.evaluate(() => [...(globalThis as Watched).blocks]);
    };
    const selected = async () => Number(await drawnCells(page).getAttribute("data-selected"));
    await step("click", () => page.mouse.click(middle.x, middle.y));
    await step("state of one cell", async () => {
      await page.keyboard.press("j");
      await expect(drawnCells(page)).toHaveAttribute("data-selected", "1");
      await page.keyboard.press("p");
      await expect(save(page)).toHaveAttribute("data-save", "saved");
    });
    await step("whole slide again", () => page.keyboard.press("0"));
    await step("leave", () => page.keyboard.press("Escape"));
    await step("box", async () => {
      await page.keyboard.down("Shift");
      await drag(page, [
        { x: box.x + 60, y: box.y + 120 },
        { x: box.x + box.width - 200, y: box.y + box.height - 160 },
      ]);
      await page.keyboard.up("Shift");
    });
    const boxed = await selected();
    await step("clear", () => page.keyboard.press("Escape"));
    await step("loop", async () => {
      await page.keyboard.press("l");
      await drag(page, [
        { x: box.x + 200, y: box.y + 150 },
        { x: box.x + 800, y: box.y + 200 },
        { x: box.x + 700, y: box.y + 650 },
        { x: box.x + 250, y: box.y + 600 },
        { x: box.x + 200, y: box.y + 160 },
      ]);
    });
    const looped = await selected();
    await step("clear loop", async () => {
      await page.keyboard.press("Escape");
      await page.keyboard.press("Escape");
    });
    await step("cutoff", async () => {
      await page.keyboard.press(".");
      await expect(save(page)).toHaveAttribute("data-save", "saved");
    });
    const slider = page.getByRole("slider", { name: "Positive from this darkness" });
    const handle = await slider.boundingBox();
    if (handle === null) throw new Error("The cutoff is not on screen");
    await step("cutoff by mouse", () =>
      drag(page, [
        { x: handle.x + handle.width / 2, y: handle.y + 30 },
        { x: handle.x + 60, y: handle.y + 30 },
      ]),
    );
    const list = page.getByTestId("count-cells-grid");
    await step("open the undefined list", async () => {
      await page.getByTestId("count-undefined-list").click();
      await expect(list).toBeVisible();
    });
    await step("scroll the undefined list", async () => {
      await list.hover();
      for (let at = 0; at < 8; at += 1) await page.mouse.wheel(0, 1200);
    });
    console.log(
      JSON.stringify({
        boxed,
        looped,
        undefined: await amount(page, "undefined"),
        longest: Object.fromEntries(
          Object.entries(found).map(([name, blocks]) => [name, Math.max(0, ...blocks)]),
        ),
        all: found,
      }),
    );
    for (const [name, blocks] of Object.entries(found))
      expect.soft(Math.max(0, ...blocks), name).toBeLessThanOrEqual(longestBlock);
  });
