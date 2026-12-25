import { expect, type Page, test } from "./a11y.ts";
import { chromeBudget, chromeShare } from "./chrome-share.ts";
import { liveProject, liveSlide, liveTask, openLiveObjects } from "./live-viewer.ts";

const comparing = `/projects/${liveProject}/slides/${liveSlide}?task=${liveTask}&mode=review&layout=compare`;

const minimap = (page: Page) => page.locator('[data-slot="smart-minimap"]');

test.setTimeout(60_000);

test("picking the reading slide for the right side swaps the sides", async ({ page }) => {
  await page.goto(comparing);
  await expect(page.getByTestId("slide-stage")).toHaveAttribute("data-state", "ready", {
    timeout: 30_000,
  });
  const right = page.getByRole("listbox", { name: "Slide for the right side" });
  const before = await page.locator('[data-slot="compare-home"]').getAttribute("aria-label");
  await right.getByRole("option", { name: /swaps the sides/ }).click();
  await expect(right).toHaveCount(0);
  await expect(page).toHaveURL(/layout=compare/);
  await expect(page.locator('[data-pane="right"]')).toHaveAccessibleName(
    (before ?? "").replace(/^Left/, "Right"),
  );
});

test("focus mode answers from the keys and the key in the pill brings the interface back", async ({
  page,
}) => {
  await openLiveObjects(page, "&object=T5&layout=focus", "attached");
  await expect(page.getByTestId("focus-mode")).toBeVisible();
  await expect(page.getByRole("banner")).toHaveCount(0);
  await expect(page.getByTestId("slide-stage")).toHaveAttribute("data-state", "ready", {
    timeout: 30_000,
  });
  const card = page.locator('[data-slot="focus-card"]');
  await expect(card).toContainText("T5");
  const put = page.waitForRequest(
    (request) => request.method() === "PUT" && request.url().includes("/decisions/T5"),
  );
  const agree = card.getByRole("button", { name: /agree/ }).first();
  await page.keyboard.press((await agree.locator("kbd").first().innerText()).toLowerCase());
  await put;
  await expect(card.getByText(/Decided\. Press a key again to change it\./)).toBeVisible();
  await expect(page.getByRole("button", { name: "Show the interface" })).toBeVisible();
  await page.keyboard.press("ControlOrMeta+Backslash");
  await expect(page.getByTestId("focus-mode")).toHaveCount(0);
  await expect(page.getByTestId("stage-review-objects")).toBeVisible();
  expect(new URL(page.url()).searchParams.get("focus")).toBeNull();
  expect(new URL(page.url()).searchParams.get("layout")).toBeNull();
});

test("in focus mode Shift+N on a decided object opens its note editor with the interface back", async ({
  page,
}) => {
  await openLiveObjects(page, "&object=T5&layout=focus", "attached");
  await expect(page.getByTestId("slide-stage")).toHaveAttribute("data-state", "ready", {
    timeout: 30_000,
  });
  await expect(page.getByTestId("focus-notices")).toBeAttached();
  const card = page.locator('[data-slot="focus-card"]');
  await expect(card).toContainText("T5");
  await page.keyboard.press("Shift+N");
  await expect(page.getByTestId("focus-mode")).toBeVisible();
  await card.getByRole("button", { name: /agree/ }).first().click();
  await expect(card.getByText(/Decided\. Press a key again to change it\./)).toBeVisible();
  await page.keyboard.press("Shift+N");
  await expect(page.getByTestId("focus-mode")).toHaveCount(0);
  await expect(page.getByRole("textbox", { name: "Note on your decision for T5" })).toBeFocused();
});

test("the focus key hides the top bar, rail and inspector and brings them back", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openLiveObjects(page, "&object=T5");
  await expect(page.getByTestId("slide-stage")).toHaveAttribute("data-state", "ready", {
    timeout: 30_000,
  });
  await expect(page.locator("header")).toBeVisible();
  await expect(page.locator('[data-slot="tool-rail"]')).toBeVisible();
  await expect(page.locator('[data-slot="side-panel"]')).toBeVisible();
  const before = await chromeShare(page);
  expect(before).toBeGreaterThan(0);
  expect(before).toBeLessThan(chromeBudget);

  await page.keyboard.press("Control+Backslash");
  await expect(page.getByTestId("focus-mode")).toBeVisible();
  await expect(page.locator("header")).toHaveCount(0);
  await expect(page.locator('[data-slot="tool-rail"]')).toHaveCount(0);
  await expect(page.locator('[data-slot="side-panel"]')).toHaveCount(0);
  await expect(page.locator('[data-slot="floating-pill"]')).toBeVisible();
  await expect(page.locator('[data-slot="focus-card"]')).toBeVisible();
  await expect(page.locator('[data-slot="magnification-bar"]')).toBeVisible();
  expect(await chromeShare(page)).toBe(0);
  const stage = await page.getByTestId("slide-stage").boundingBox();
  if (stage === null) throw new Error("the stage has no box");
  const zoomIn = async () => {
    await page.mouse.move(stage.x + stage.width / 2, stage.y + stage.height / 2);
    for (let step = 0; step < 5; step += 1) {
      await page.mouse.wheel(0, -600);
      await page.waitForTimeout(60);
    }
  };
  await zoomIn();
  await expect(minimap(page)).toBeVisible();
  await page.keyboard.press("0");
  await expect(minimap(page)).toHaveCount(0);
  await zoomIn();
  await expect(minimap(page)).toBeVisible();
  await expect(page.getByTestId("focus-mode")).toBeVisible();

  await page.keyboard.press("Control+Backslash");
  await expect(page.getByTestId("focus-mode")).toHaveCount(0);
  await expect(page.locator("header")).toBeVisible();
  await expect(page.locator('[data-slot="side-panel"]')).toBeVisible();
});

const outlineToggle = (page: Page) =>
  page.getByRole("switch", { name: "Tumor map outline on the right" });

async function compareWithOptions(page: Page, href: string) {
  await page.goto(href);
  await expect(page.getByTestId("slide-stage")).toHaveAttribute("data-state", "ready", {
    timeout: 30_000,
  });
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Compare options" }).click();
}

test("the tumor map outline draws on the right once it holds the task slide", async ({ page }) => {
  await compareWithOptions(page, comparing);
  const engine = page.locator('[data-pane="right"]').getByTestId("still-engine");
  const drawn = () => engine.getAttribute("data-overlays").then((value) => Number(value ?? 0));
  await page.getByRole("button", { name: "Swap sides" }).click();
  await expect(page.locator('[data-pane="right"]')).toHaveAccessibleName(/^Right: A1/);
  await expect(engine).toHaveAttribute("data-state", "ready", { timeout: 20_000 });
  expect(await drawn()).toBe(0);
  if (!(await outlineToggle(page).isVisible())) {
    await page.getByRole("button", { name: "Compare options" }).click();
  }
  await expect(outlineToggle(page)).toBeEnabled({ timeout: 20_000 });
  await outlineToggle(page).click();
  await expect.poll(drawn).toBeGreaterThan(0);
  await outlineToggle(page).click();
  await expect.poll(drawn).toBe(0);
});

const outlineSetOf = (slide: string, id: string) => ({
  id,
  project_id: "00000000-0000-4000-8003-000000000007",
  slide_id: slide,
  name: "Outside model",
  model_version: null,
  source: "import",
  source_file: "outside.geojson",
  produced_at: null,
  status: "ready",
  error_code: null,
  cell_count: 0,
  region_count: 2,
  zone_count: 0,
  created_by_user_id: null,
  created_at: "2026-11-15T09:00:00+01:00",
});

test("the tumor map outline draws a slide outside the task from its own result set", async ({
  page,
}) => {
  await page.goto(comparing);
  const engine = page.locator('[data-pane="right"]').getByTestId("still-engine");
  await expect(engine).toBeAttached({ timeout: 30_000 });
  const slide = (await engine.getAttribute("data-slide")) ?? "";
  const setId = "00000000-0000-4000-8009-0000000000d1";
  await page.addInitScript(
    ({ set, status }) => {
      (window as unknown as { __parfocalFake: unknown }).__parfocalFake = {
        statuses: { "outside-run": status },
        chosen: [],
        left: [],
        sets: [set],
      };
    },
    {
      set: outlineSetOf(slide, setId),
      status: { kind: "result", status: "ready", slide_id: slide, result_set_id: setId },
    },
  );
  await compareWithOptions(page, comparing);
  const toggle = outlineToggle(page);
  await expect(toggle).toBeEnabled({ timeout: 30_000 });
  await expect(engine).toHaveAttribute("data-objects", "0");
  await toggle.click();
  await expect
    .poll(async () => Number(await engine.getAttribute("data-objects")))
    .toBeGreaterThan(0);
  await toggle.click();
  await expect(engine).toHaveAttribute("data-objects", "0");
});

test("the tumor map outline toggle of a slide with no tumor map is disabled with a reason", async ({
  page,
}) => {
  await compareWithOptions(page, comparing);
  const toggle = outlineToggle(page);
  await expect(toggle).toBeDisabled({ timeout: 30_000 });
  await expect(toggle).toHaveAttribute("title", "This slide has no tumor map");
});
