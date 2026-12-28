import { expect, type Page, test } from "./a11y.ts";
import { askBlind } from "./blind-task.ts";

const p07 = "00000000-0000-4000-8003-000000000007";
const rt14 = "00000000-0000-4000-8007-000000000014";
const a1 = "00000000-0000-4000-8005-000000000001";

test.use({ viewport: { width: 1280, height: 720 } });
test.describe.configure({ timeout: 120_000 });

const blocks = [
  ["Model warnings", "model-warnings"],
  ["Track record block", "track-record"],
  ["Calibration details block", "calibration-details"],
] as const;

const panel = (page: Page) => page.getByTestId("stage-review-objects");
const block = (page: Page, slot: string) => panel(page).locator(`[data-slot="${slot}"]`);

async function weakModel(page: Page) {
  await page.addInitScript(() => {
    const original = window.fetch.bind(window);
    window.fetch = async (input, init) => {
      const url = input instanceof Request ? input.url : String(input);
      if (/\/track-record$/.test(new URL(url, location.href).pathname)) {
        const typers = [{ typer: "HoVer-NeXt", checked: 40, kept: 30, overall_kept_share: 0.8 }];
        return new Response(JSON.stringify({ typers }), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      const response = await original(input, init);
      if (!response.ok || !/\/typer$/.test(new URL(url, location.href).pathname)) return response;
      const typer = (await response.clone().json()) as object;
      return new Response(
        JSON.stringify({ ...typer, name: "HoVer-NeXt", test_set_accuracy: 0.66 }),
        {
          status: response.status,
          headers: response.headers,
        },
      );
    };
  });
}

async function open(page: Page, slide: string, task: string, mode: "review" | "guided") {
  await page.goto(`/projects/${p07}/slides/${slide}?task=${task}&mode=${mode}`);
  await expect(panel(page)).toHaveAttribute("data-ready", "true", { timeout: 25_000 });
}

test("a model under its accuracy floor warns, and each switch in Settings takes its block away", async ({
  page,
}) => {
  await weakModel(page);
  await open(page, a1, rt14, "review");
  await expect(block(page, "model-warnings")).toContainText("HoVer-NeXt typed only 66%");
  for (const [, slot] of blocks) await expect(block(page, slot)).toHaveCount(1);
  for (const [name, slot] of blocks) {
    await page.goto("/settings/ai");
    await page.getByRole("dialog", { name: "Settings" }).getByRole("switch", { name }).click();
    await open(page, a1, rt14, "review");
    const left = blocks.slice(blocks.findIndex((item) => item[1] === slot) + 1);
    for (const [, other] of left) await expect(block(page, other)).toHaveCount(1);
    await expect(block(page, slot)).toHaveCount(0);
  }
});

test("the blocks sit below the answer buttons in a guided review and push none away", async ({
  page,
}) => {
  await weakModel(page);
  await open(page, a1, rt14, "guided");
  await page.getByRole("button", { name: "Got it, start" }).click();
  await expect(block(page, "model-warnings")).toHaveCount(1);
  const answers = await page
    .getByTestId("inspector-objects-foot")
    .getByRole("group", { name: /^Your answer on / })
    .boundingBox();
  const underAnswers = (answers?.y ?? Number.NaN) + (answers?.height ?? Number.NaN);
  for (const [, slot] of blocks) {
    await expect(block(page, slot)).toHaveCount(1);
    expect((await block(page, slot).boundingBox())?.y).toBeGreaterThan(underAnswers);
  }
});

test("a model above its floor does not warn", async ({ page }) => {
  await open(page, a1, rt14, "review");
  await expect(block(page, "calibration-details")).toHaveCount(1);
  await expect(block(page, "model-warnings")).toHaveCount(0);
});

test("a blind task and a hidden AI answer show none of the blocks", async ({ page }) => {
  const asked: string[] = [];
  page.on("request", (request) => {
    if (/\/typer$/.test(new URL(request.url()).pathname)) asked.push(request.url());
  });
  await askBlind(page);
  await open(page, a1, rt14, "guided");
  await expect(
    page
      .getByTestId("inspector-objects-foot")
      .getByRole("group", { name: /^Your answer on / })
      .getByRole("button")
      .first(),
  ).toBeVisible();
  for (const [, slot] of blocks) await expect(block(page, slot)).toHaveCount(0);
  expect(asked).toEqual([]);
});

test("hiding the confidence hides the blocks", async ({ page }) => {
  await open(page, a1, rt14, "review");
  await expect(block(page, "calibration-details")).toHaveCount(1);
  await page.getByTestId("stage-inspector").getByRole("tab", { name: "Display" }).click();
  await page
    .getByTestId("stage-display")
    .getByRole("radiogroup", { name: "Confidence" })
    .getByRole("radio", { name: "Hidden" })
    .click();
  for (const [, slot] of blocks) await expect(page.locator(`[data-slot="${slot}"]`)).toHaveCount(0);
});
