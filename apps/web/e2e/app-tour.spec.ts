import { expect, type Page, test } from "@playwright/test";

const chapterTitles = [
  "Upload and import",
  "Review as reviewer A",
  "Projects and their settings",
  "The viewer and its tabs",
  "Annotate as an expert",
  "Create a review task",
  "Review as reviewer B and as a viewer",
  "The queue and adjudication",
  "Sign off, evaluation and dataset",
  "Folders",
  "Jobs and model runs",
  "Search",
  "Notifications and comments",
  "Team and settings",
  "Admin",
  "The participant study",
];

const fakeDataFallbacks = [
  "#annotate-task-panel|",
  "#start-run|",
  "#mark-slide-checked|",
  "decision-buttons|main",
  "queue-send|",
  "main|[data-slot=",
  "#dataset-",
  "#study-",
  '[data-slot="jobs-button"]|',
  "#slides-table",
];

type Rect = { x: number; y: number; width: number; height: number };

const shownBox = (page: Page, selector: string) =>
  page.evaluate((query) => {
    for (const one of query.split("\n")) {
      for (const element of document.querySelectorAll(one)) {
        const rect = element.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) {
          return { x: rect.left, y: rect.top, width: rect.width, height: rect.height };
        }
      }
    }
    return null;
  }, selector);

const covers = (outer: Rect, inner: Rect) =>
  outer.x <= inner.x + 0.5 &&
  outer.y <= inner.y + 0.5 &&
  outer.x + outer.width >= inner.x + inner.width - 0.5 &&
  outer.y + outer.height >= inner.y + inner.height - 0.5;

const overlaps = (a: Rect, b: Rect) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

const ended = "ended";

const placeInTour = (page: Page, before: string) =>
  page
    .evaluate((over) => {
      const kept = window.localStorage.getItem("parfocal.app-tour");
      return kept === null ? over : String((JSON.parse(kept) as { index: number }).index + 1);
    }, ended)
    .catch(() => before);

async function playChapter(page: Page, title: string, reloadAt: number | null) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await page.getByRole("button", { name: "Account menu" }).click();
  await page.getByRole("menuitem", { name: "Tour of the app" }).click();
  const menu = page.getByRole("dialog", { name: "Tour of the app" });
  await menu.getByRole("button", { name: `Play ${title}`, exact: true }).click();
  const bubble = page.getByTestId("tour-bubble");
  const ring = page.getByTestId("tour-ring");
  const seen: string[] = [];
  for (let count = 0; count < 40; count += 1) {
    await expect(bubble).toBeVisible({ timeout: 20_000 });
    const number = Number(await bubble.getAttribute("data-step"));
    const switchButton = bubble.getByTestId("tour-switch");
    if (await switchButton.isVisible()) {
      const loaded = page.waitForEvent("load", { timeout: 30_000 });
      await switchButton.click();
      await loaded;
      await expect(bubble).toHaveAttribute("data-step", String(number), { timeout: 20_000 });
      await expect(switchButton).toBeHidden({ timeout: 20_000 });
    }
    const anchorName = (await bubble.getAttribute("data-anchor")) ?? "";
    const selector = (await bubble.getAttribute("data-selector")) ?? "";
    const advance = await bubble.getAttribute("data-advance");
    const label = `step ${number} ${anchorName} on ${page.url()}`;
    seen.push(anchorName);
    await expect(bubble).toContainText("You are ");
    await expect(ring, `${label} rings nothing`).toBeVisible({ timeout: 30_000 });
    await expect
      .poll(
        async () => {
          const anchor = await shownBox(page, selector);
          const ringBox = await ring.boundingBox();
          return anchor !== null && ringBox !== null && covers(ringBox, anchor);
        },
        { message: `${label} ring does not cover the anchor` },
      )
      .toBe(true);
    await expect
      .poll(
        async () => {
          const anchor = await shownBox(page, selector);
          const bubbleBox = await bubble.boundingBox();
          if (anchor === null || bubbleBox === null) return false;
          const large = anchor.width * anchor.height >= 1440 * 900 * 0.4;
          return large || !overlaps(anchor, bubbleBox);
        },
        { message: `${label} bubble covers the anchor` },
      )
      .toBe(true);
    await expect(bubble.getByTestId("tour-anchor-missing")).toHaveCount(0);
    await expect
      .poll(() => bubble.getAttribute("data-route"), {
        message: `${label} route`,
        timeout: 20_000,
      })
      .toMatch(/^(exact|fallback)$/);
    if (!fakeDataFallbacks.some((prefix) => anchorName.startsWith(prefix))) {
      expect(await bubble.getAttribute("data-match"), `${label} ringed a fallback`).toBe("0");
    }
    if ((await bubble.getAttribute("data-gpu")) === "yes") {
      await expect(bubble.getByTestId("tour-gpu-note")).toBeVisible();
    }
    if (reloadAt === count) {
      await page.reload();
      await expect(bubble).toHaveAttribute("data-step", String(number), { timeout: 20_000 });
      await expect(ring).toBeVisible({ timeout: 20_000 });
    }
    if (advance === "next") {
      await bubble.getByTestId("tour-next").click();
    } else {
      await page.locator(selector.split("\n").join(",")).locator("visible=true").first().click();
    }
    let place = String(number);
    await expect
      .poll(
        async () => {
          place = await placeInTour(page, String(number));
          return place;
        },
        { message: `${label} moves on`, timeout: 20_000 },
      )
      .not.toBe(String(number));
    if (place === ended) return seen;
    await expect(bubble).toHaveAttribute("data-step", place, { timeout: 20_000 });
  }
  throw new Error(`the chapter ${title} did not end`);
}

test("the tour menu lists every chapter", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Account menu" }).click();
  await page.getByRole("menuitem", { name: "Tour of the app" }).click();
  const menu = page.getByRole("dialog", { name: "Tour of the app" });
  for (const [index, title] of chapterTitles.entries()) {
    await expect(menu).toContainText(`${index + 1} · ${title}`);
  }
  await expect(menu.getByRole("button", { name: /^Play (?!all)/ })).toHaveCount(
    chapterTitles.length,
  );
});

for (const [index, title] of chapterTitles.entries()) {
  test(`chapter ${index + 1} plays on the app, ringing every control: ${title}`, async ({
    page,
  }) => {
    test.setTimeout(240_000);
    const seen = await playChapter(page, title, index === 0 ? 2 : null);
    expect(seen.length).toBeGreaterThan(2);
  });
}

test("a missing control says so and offers Next instead of hanging", async ({ page }) => {
  await page.addInitScript(() => {
    window.localStorage.setItem(
      "parfocal.app-tour",
      JSON.stringify({ index: 4, playAll: false, acting: "researcher" }),
    );
  });
  await page.addInitScript(() => {
    new MutationObserver(() => {
      for (const element of document.querySelectorAll('[data-tour="project-upload"]')) {
        element.removeAttribute("data-tour");
      }
    }).observe(document, { subtree: true, childList: true, attributes: true });
  });
  await page.goto("/");
  const bubble = page.getByTestId("tour-bubble");
  await expect(bubble).toHaveAttribute("data-step", "5");
  await expect(bubble.getByTestId("tour-anchor-missing")).toBeVisible({ timeout: 15_000 });
  await bubble.getByRole("button", { name: "Next" }).click();
  await expect(bubble).toHaveAttribute("data-step", "6");
});

test("at sign-off the tour rings what blocks signing and covers neither it nor the button", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await page.getByRole("button", { name: "Account menu" }).click();
  await page.getByRole("menuitem", { name: "Tour of the app" }).click();
  await page
    .getByRole("dialog", { name: "Tour of the app" })
    .getByRole("button", { name: "Play Sign off, evaluation and dataset", exact: true })
    .click();
  const bubble = page.getByTestId("tour-bubble");
  await bubble.getByTestId("tour-switch").click({ timeout: 30_000 });
  await expect(bubble).toHaveAttribute("data-match", "0", { timeout: 30_000 });
  const zone = page.getByTestId("sign-off-blockers");
  const button = page.getByRole("dialog", { name: /^Sign off/ }).getByRole("button", {
    name: /^Sign/,
  });
  await expect(page.getByTestId("tour-ring")).toBeVisible();
  await expect
    .poll(async () => {
      const card = await bubble.boundingBox();
      const boxes = [await zone.boundingBox(), await button.boundingBox()];
      return boxes.every((box) => card !== null && box !== null && !overlaps(box, card));
    })
    .toBe(true);
  if (process.env.TOUR_SHOT) await page.screenshot({ path: process.env.TOUR_SHOT });
});
