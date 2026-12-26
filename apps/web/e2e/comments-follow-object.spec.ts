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

async function clickObjectNear(page: Page, id: string) {
  const tag = await stage(page).locator(`[data-object="${id}"]`).first().boundingBox();
  if (tag === null) throw new Error(`${id} has no tag on the slide`);
  await page.mouse.click(tag.x - 40, tag.y + 60);
  await cameraAtRest(page);
}

test.describe("on a desktop", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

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

  test("the tables open from one row at the end of the Objects tab", async ({ page }) => {
    await open(page, review);
    const row = page.getByTestId("stage-tables");
    const regions = row.getByRole("button", { name: "Region table" });
    await expect(row.getByRole("button", { name: "Object table" }).locator("svg")).toHaveCount(1);
    await expect(regions.locator("svg")).toHaveCount(1);
    const list = (await page.getByTestId("object-list").boundingBox())?.y ?? 0;
    expect((await row.boundingBox())?.y ?? 0).toBeGreaterThan(list);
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
      expect(room?.height ?? 0).toBeGreaterThan(280);
      const light = await page.getByTestId("display-slide-look").boundingBox();
      expect((light?.y ?? 0) + (light?.height ?? 999)).toBeLessThanOrEqual(844);
      const rail = await page.getByRole("toolbar", { name: "Tools" }).boundingBox();
      expect((rail?.y ?? 0) + (rail?.height ?? 999)).toBeLessThanOrEqual(
        (room?.y ?? 0) + (room?.height ?? 0) + 1,
      );
      await press("Comments");
      await expect(page.getByTestId("stage-comments")).toBeInViewport();
    });

    test("a comment is written, left and taken up again", async ({ page }) => {
      await open(page, plain);
      const room = (await stage(page).boundingBox()) ?? { x: 0, y: 0, width: 0, height: 0 };
      const at = { x: room.x + room.width - 60, y: room.y + room.height * 0.7 };
      const press = (x: number, y: number) =>
        touch ? page.touchscreen.tap(x, y) : page.mouse.click(x, y);
      await page
        .getByRole("toolbar", { name: "Tools" })
        .getByRole("button", { name: /^Comment/ })
        .click();
      await press(at.x, at.y);
      await field(page).fill("Seen on the phone");
      await page
        .getByRole("toolbar", { name: "Tools" })
        .getByRole("button", { name: /^Select/ })
        .click();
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
