import type { Locator } from "@playwright/test";
import { expect, type Page, test } from "./a11y.ts";
import { cameraAtRest } from "./camera-rest.ts";

const p07 = "00000000-0000-4000-8003-000000000007";
const rt14 = "00000000-0000-4000-8007-000000000014";
const a1 = "00000000-0000-4000-8005-000000000001";
const tumor044 = "00000000-0000-4000-8005-000000000005";
const review = `/projects/${p07}/slides/${a1}?task=${rt14}&mode=review`;
const plain = `/projects/${p07}/slides/${tumor044}`;

const stage = (page: Page) => page.getByTestId("slide-stage");
const composer = (page: Page) => page.getByTestId("pin-composer");
const field = (page: Page) => composer(page).getByRole("textbox");
const notes = (page: Page) => page.getByTestId("stage-object-notes");
const named = (page: Page) => notes(page).locator('[data-slot="object-id-tag"]').first();
const cards = (page: Page) => page.locator('[data-slot="thread-card"]');
const draftMarks = (page: Page) => page.getByTestId("comment-draft-mark");

async function open(page: Page, url: string) {
  await page.goto(url);
  await expect(stage(page)).toHaveAttribute("data-state", "ready", { timeout: 60_000 });
  await cameraAtRest(page);
  await page.evaluate(() => {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  });
}

const contrastOf = (target: Locator) =>
  target.evaluate((node) => {
    const canvas = document.createElement("canvas");
    canvas.width = 1;
    canvas.height = 1;
    const paint = canvas.getContext("2d", { willReadFrequently: true });
    if (paint === null) return 0;
    const chain: Element[] = [];
    for (let at: Element | null = node; at !== null; at = at.parentElement) chain.unshift(at);
    const light = () => {
      const [red = 0, green = 0, blue = 0] = paint.getImageData(0, 0, 1, 1).data;
      const part = (value: number) =>
        value / 255 <= 0.03928 ? value / 255 / 12.92 : ((value / 255 + 0.055) / 1.055) ** 2.4;
      return 0.2126 * part(red) + 0.7152 * part(green) + 0.0722 * part(blue);
    };
    for (const item of chain) {
      paint.fillStyle = getComputedStyle(item).backgroundColor;
      paint.fillRect(0, 0, 1, 1);
    }
    const under = light();
    paint.globalAlpha = chain.reduce(
      (all, item) => all * Number(getComputedStyle(item).opacity),
      1,
    );
    paint.fillStyle = getComputedStyle(node).color;
    paint.fillRect(0, 0, 1, 1);
    const over = light();
    return (Math.max(over, under) + 0.05) / (Math.min(over, under) + 0.05);
  });

async function pickTool(page: Page, name: RegExp) {
  const tools = page.getByRole("toolbar", { name: "Tools" });
  await tools.getByRole("button", { name: /^Tools, / }).click();
  await tools.getByRole("button", { name }).click();
  await expect(tools.getByRole("button")).toHaveCount(1);
}

async function clickObjectNear(page: Page, id: string) {
  const tag = await stage(page).locator(`[data-object="${id}"]`).first().boundingBox();
  if (tag === null) throw new Error(`${id} has no tag on the slide`);
  await page.mouse.click(tag.x - 40, tag.y + 60);
  await cameraAtRest(page);
}

test.describe("on a desktop", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("the slide says which object the comments go to, only while the Comments tab is open", async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await open(page, `${review}&object=T5&tab=comments`);
    const pill = page.getByTestId("commenting-on");
    const mark = page.getByTestId("current-mark");
    await expect(pill).toHaveText("Commenting on T5");
    await expect(mark.locator("g[transform] path")).toHaveCount(3);
    const shape = await mark.locator("g").boundingBox();
    const at = await pill.boundingBox();
    expect(Math.abs((at?.y ?? 0) + (at?.height ?? 0) - (shape?.y ?? 0))).toBeLessThan(16);
    await expect(notes(page).getByRole("heading").first()).toContainText("Comments on T5");
    await expect(notes(page)).toContainText("Tumor region");
    await clickObjectNear(page, "T3");
    await expect(pill).toHaveText(`Commenting on ${await named(page).textContent()}`);
    await page.getByRole("tab", { name: /Objects/ }).click();
    await expect(pill).toHaveCount(0);
    await expect(mark).toBeVisible();
  });

  test("guided review names the object and its class above the comments", async ({ page }) => {
    await open(page, `${review.replace("mode=review", "mode=guided")}&object=T5&tab=comments`);
    await expect(notes(page).getByRole("heading").first()).toContainText("Comments on T5");
    await expect(notes(page)).toContainText("Tumor region");
    await expect(page.getByTestId("commenting-on")).toHaveText("Commenting on T5");
  });

  for (const theme of ["light", "dark"]) {
    test(`Send, Submit and Reset can be read while they are off in ${theme}`, async ({ page }) => {
      await open(page, `${review}&object=T5&tab=comments`);
      await page.evaluate((name) => {
        document.documentElement.dataset["theme"] = name;
      }, theme);
      const send = notes(page).getByRole("button", { name: /^Send/ });
      await expect(send).toBeDisabled();
      await expect.poll(() => contrastOf(send)).toBeGreaterThan(4.5);
      await expect.poll(() => contrastOf(send.locator("kbd"))).toBeGreaterThan(4.5);
      const submit = page.getByTestId("top-submit");
      await expect(submit).toBeDisabled();
      await expect.poll(() => contrastOf(submit)).toBeGreaterThan(4.5);
      await page.getByRole("tab", { name: "Display" }).click();
      const reset = page.getByRole("button", { name: "Reset slide light" });
      await expect(reset).toBeDisabled();
      await expect.poll(() => contrastOf(reset)).toBeGreaterThan(4.5);
    });
  }

  for (const height of [900, 720]) {
    test(`the object list keeps room above the decision box at 1440 by ${height}`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: 1440, height });
      await open(page, `${review}&object=T5&tab=objects`);
      const foot = page.locator('[data-slot="side-panel-foot"]');
      await expect(foot.getByRole("button", { name: /Not sure/ })).toBeInViewport({ ratio: 1 });
      const top = (await foot.boundingBox())?.y ?? 0;
      const list = await page.getByTestId("object-list").boundingBox();
      expect(top - (list?.y ?? 999)).toBeGreaterThan(height === 900 ? 380 : 200);
      const table = page.getByRole("button", { name: "Object table" });
      await expect(table).toBeInViewport({ ratio: 1 });
      await table.click();
      await expect(table).toHaveAttribute("aria-pressed", "true");
    });
  }

  test("the clicked object is the one the tab and the comment box name", async ({ page }) => {
    test.setTimeout(90_000);
    await open(page, `${review}&object=T5&tab=comments`);
    await expect(named(page)).toHaveText("T5");
    await clickObjectNear(page, "T3");
    await expect(named(page)).not.toHaveText("T5");
    const clicked = (await named(page).textContent()) ?? "";
    await page.keyboard.press("c");
    await expect(page.getByTestId("comment-target")).toContainText(`Comment on ${clicked}`);
    await page.keyboard.press("Escape");
    await page.getByRole("tab", { name: /Objects/ }).click();
    await expect(page.getByTestId("stage-review-objects")).toHaveAttribute("data-current", clicked);
  });

  test("the comment box closes on a click away, a tool change and Escape and keeps the text of its object", async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await open(page, `${review}&object=T5&tab=comments`);
    const box = (await stage(page).boundingBox()) ?? { x: 0, y: 0, width: 0, height: 0 };

    await page.keyboard.press("c");
    await field(page).pressSequentially("Edge is soft");
    await expect(notes(page).getByRole("textbox")).toHaveValue("Edge is soft");
    await page.keyboard.press("Escape");
    await expect(composer(page)).toHaveCount(0);
    await expect(draftMarks(page)).toHaveCount(1);

    await draftMarks(page).click();
    await expect(field(page)).toHaveValue("Edge is soft");
    await page.getByRole("toolbar", { name: "Tools" }).getByRole("button").nth(1).click();
    await expect(composer(page)).toHaveCount(0);

    await draftMarks(page).click();
    await expect(field(page)).toHaveValue("Edge is soft");
    await page.keyboard.press("Escape");
    await page.keyboard.press("v");
    await draftMarks(page).click();
    await expect(composer(page)).toBeVisible();
    await page.mouse.click(box.x + box.width - 30, box.y + box.height - 160);
    await expect(composer(page)).toHaveCount(0);
    await expect(draftMarks(page)).toHaveCount(1);

    await page.reload();
    await expect(stage(page)).toHaveAttribute("data-state", "ready", { timeout: 60_000 });
    await cameraAtRest(page);
    await clickObjectNear(page, "T3");
    await expect(named(page)).not.toHaveText("T5");
    await expect(notes(page).getByRole("textbox")).toHaveValue("");
    await draftMarks(page).click();
    await expect(page.getByTestId("comment-target")).toContainText("Comment on T5");
    await expect(field(page)).toHaveValue("Edge is soft");
    await page.keyboard.press("Enter");
    await expect(composer(page)).toHaveCount(0);
    await expect(draftMarks(page)).toHaveCount(0);
  });

  test("a draft at a point waits at its own place", async ({ page }) => {
    await open(page, plain);
    const box = (await stage(page).boundingBox()) ?? { x: 0, y: 0, width: 0, height: 0 };
    await page.keyboard.press("c");
    await page.mouse.click(box.x + 500, box.y + 90);
    await field(page).pressSequentially("Look here");
    await page.mouse.click(box.x + 800, box.y + 90);
    await expect(field(page)).toHaveValue("");
    await page.keyboard.press("Escape");
    await expect(draftMarks(page)).toHaveCount(1);
    await draftMarks(page).click();
    await expect(field(page)).toHaveValue("Look here");
    await composer(page).getByRole("button", { name: "Discard draft" }).click();
    await expect(composer(page)).toHaveCount(0);
    await expect(draftMarks(page)).toHaveCount(0);
  });

  test("a comment opens from its mark on the slide while selecting", async ({ page }) => {
    await open(page, `${review}&object=T5&tab=comments`);
    await expect(stage(page)).toHaveAttribute("data-tool", "select");
    await stage(page).locator('[data-slot="comment-anchor"][data-anchor="T2"]').click();
    const thread = page.getByTestId("pin-thread");
    await expect(thread).toContainText("Does the boundary run past the capsule fold");
    await expect(named(page)).toHaveText("T2");
    await expect(cards(page).filter({ hasText: "T2" })).toHaveAttribute("data-selected", "true");
    await thread.getByRole("textbox").fill("Yes, it does");
    await page.keyboard.press("Escape");
    await expect(thread).toHaveCount(0);
    await expect(notes(page).getByRole("textbox")).toHaveValue("Yes, it does");
  });

  test("a comment opens from the tab by mouse and by keyboard", async ({ page }) => {
    await open(page, `${review}&object=T5&tab=comments`);
    const card = cards(page).filter({ hasText: "T2" });
    await card.getByRole("button").first().click();
    await expect(named(page)).toHaveText("T2");
    await expect(notes(page)).toContainText("Does the boundary run past the capsule fold");
    await expect(notes(page)).toBeInViewport();
    await expect(card).toHaveAttribute("data-selected", "true");
    await notes(page).getByRole("button", { name: "All comments on this slide" }).click();
    await expect(notes(page)).toHaveCount(0);
    await card.getByRole("button").first().focus();
    await page.keyboard.press("Enter");
    await expect(named(page)).toHaveText("T2");
  });

  test("a comment at a point opens in place in the tab", async ({ page }) => {
    await open(page, `${plain}?tab=comments`);
    const box = (await stage(page).boundingBox()) ?? { x: 0, y: 0, width: 0, height: 0 };
    await page.keyboard.press("c");
    await page.mouse.click(box.x + 500, box.y + 90);
    await field(page).pressSequentially("Fold here");
    await page.keyboard.press("Enter");
    const card = cards(page).filter({ hasText: "Fold here" });
    await card.getByRole("button").first().click();
    await expect(card.getByTestId("pin-thread")).toContainText("Fold here");
    await card.getByRole("textbox").fill("Seen");
    await card.getByRole("button", { name: "Close thread" }).click();
    await expect(page.getByTestId("pin-thread")).toHaveCount(0);
    await card.getByRole("button").first().click();
    await expect(card.getByRole("textbox")).toHaveValue("Seen");
  });

  test("a decision note half written waits for its object", async ({ page }) => {
    await open(page, `${review}&object=T3`);
    const foot = page.getByTestId("object-foot");
    await foot.getByRole("button", { name: /Disagree/ }).click();
    await foot.getByRole("button", { name: /Add a note/ }).click();
    const note = page.getByRole("textbox", { name: "Note on your decision for T3" });
    await note.fill("Runs past the");
    await cards(page).filter({ hasText: "T2" }).getByRole("button").first().click();
    await expect(named(page)).toHaveText("T2");
    await expect(note).toHaveCount(0);
    await page.getByRole("tab", { name: /Objects/ }).click();
    await page.locator('[data-testid="object-row"][data-object="T3"]').getByRole("button").click();
    await page.getByRole("tab", { name: /Comments/ }).click();
    await expect(note).toHaveValue("Runs past the");
  });

  test("the tables open from one row above the object list", async ({ page }) => {
    await open(page, review);
    const row = page.getByTestId("stage-tables");
    const regions = row.getByRole("button", { name: "Region table" });
    await expect(row.getByRole("button", { name: "Object table" }).locator("svg")).toHaveCount(1);
    await expect(regions.locator("svg")).toHaveCount(1);
    const list = (await page.getByTestId("object-list").boundingBox())?.y ?? 0;
    expect((await row.boundingBox())?.y ?? 9999).toBeLessThan(list);
    await regions.click();
    await expect(regions).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByTestId("stage-region-table")).toBeVisible();
  });
});

for (const touch of [true, false]) {
  test.describe(touch ? "on a phone" : "in a window as narrow as a phone", () => {
    test.use({ viewport: { width: 390, height: 844 }, hasTouch: touch });

    test("the slide keeps its width above the panel and Slide light fits", async ({ page }) => {
      await open(page, plain);
      const press = (name: string) => {
        const tab = page.getByTestId("stage-inspector").getByRole("tab", { name });
        return touch ? tab.tap() : tab.click();
      };
      await press("Display");
      const sheet = page.locator('[data-slot="bottom-sheet"]');
      await expect(sheet).toHaveAttribute("data-height", "half");
      await expect
        .poll(async () => {
          const room = await stage(page).boundingBox();
          const top = (await sheet.boundingBox())?.y ?? 0;
          return room === null ? 999 : Math.round(room.y + room.height - top);
        })
        .toBe(0);
      const room = await stage(page).boundingBox();
      expect(room?.width ?? 0).toBeGreaterThan(330);
      expect(room?.height ?? 0).toBeGreaterThan(340);
      const light = await page.getByTestId("display-slide-look").boundingBox();
      expect((light?.y ?? 0) + (light?.height ?? 999)).toBeLessThanOrEqual(844);
      const rail = await page.getByRole("toolbar", { name: "Tools" }).boundingBox();
      expect((rail?.y ?? 0) + (rail?.height ?? 999)).toBeLessThanOrEqual(
        (room?.y ?? 0) + (room?.height ?? 0) + 1,
      );
      expect(rail?.height ?? 999).toBeLessThan(70);
      const header = await page.getByTestId("live-top-bar").boundingBox();
      expect(header?.height ?? 999).toBeLessThan(70);
      await press("Comments");
      await expect(page.getByTestId("stage-comments")).toBeInViewport();
    });

    test("the hint of the select tool stays short and goes away by itself", async ({ page }) => {
      await open(page, `${plain}?mode=annotate`);
      const hint = page.getByTestId("context-hints");
      await expect(hint).toBeVisible();
      const bar = await page.getByTestId("context-bar").boundingBox();
      expect(bar?.height ?? 999).toBeLessThan(80);
      await expect(hint).toHaveCount(0, { timeout: 9_000 });
    });

    test("the mode and the picture button sit behind one button", async ({ page }) => {
      await open(page, plain);
      await page.getByRole("button", { name: "More for this slide" }).click();
      await expect(page.getByTestId("save-picture")).toBeVisible();
      await page.getByRole("radio", { name: "Annotate" }).click();
      await expect(stage(page)).toHaveAttribute("data-workspace", "annotate");
    });

    test("a comment is written, left and taken up again", async ({ page }) => {
      await open(page, plain);
      const room = (await stage(page).boundingBox()) ?? { x: 0, y: 0, width: 0, height: 0 };
      const at = { x: room.x + room.width - 60, y: room.y + room.height * 0.7 };
      const press = (x: number, y: number) =>
        touch ? page.touchscreen.tap(x, y) : page.mouse.click(x, y);
      await pickTool(page, /^Comment/);
      await press(at.x, at.y);
      await field(page).fill("Seen on the phone");
      await pickTool(page, /^Select/);
      await expect(composer(page)).toHaveCount(0);
      const mark = await draftMarks(page).boundingBox();
      if (mark === null) throw new Error("the draft has no mark");
      await press(mark.x + mark.width / 2, mark.y + mark.height / 2);
      await expect(field(page)).toHaveValue("Seen on the phone");
      const card = await composer(page).boundingBox();
      const shown = (await stage(page).boundingBox()) ?? room;
      expect(card?.x ?? -1).toBeGreaterThanOrEqual(0);
      expect((card?.x ?? 0) + (card?.width ?? 999)).toBeLessThanOrEqual(390);
      expect((card?.y ?? 0) + (card?.height ?? 999)).toBeLessThanOrEqual(shown.y + shown.height);
    });
  });
}
