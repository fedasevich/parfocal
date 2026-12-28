import { expect, type Page, test } from "./a11y.ts";

const p07 = "00000000-0000-4000-8003-000000000007";
const rt14 = "00000000-0000-4000-8007-000000000014";
const a1 = "00000000-0000-4000-8005-000000000001";
const rt21 = "00000000-0000-4000-8007-000000000021";

const asksOf = (page: Page) => {
  const asked: string[] = [];
  page.on("request", (request) => {
    const url = new URL(request.url());
    const path = url.pathname.replace(/^\/e2e/, "");
    if (request.method() === "GET" && path.startsWith("/api/")) {
      asked.push(`${path}${url.search}`);
    }
  });
  return asked;
};

const repeated = (asked: readonly string[]) => [
  ...new Set(asked.filter((ask, at) => asked.indexOf(ask) !== at)),
];

const settled = async (page: Page, asked: readonly string[]) => {
  let seen = -1;
  while (seen !== asked.length) {
    seen = asked.length;
    await page.waitForTimeout(2000);
  }
};

const worklist =
  /^\/api\/(me\/(review-tasks|assigned-tasks|slides|home|notifications)|adjudications)/;

for (const [name, path] of [
  ["Home", "/"],
  ["My work", "/my-work"],
] as const) {
  test(`${name} asks for its worklist once`, async ({ page }) => {
    const asked = asksOf(page);
    await page.goto(path);
    await expect(page.getByRole("main")).toBeVisible();
    await expect.poll(() => asked.length).toBeGreaterThan(0);
    await settled(page, asked);
    console.log(`${name}: ${asked.length} requests`);
    expect(asked.some((ask) => worklist.test(ask))).toBe(true);
    expect(repeated(asked.filter((ask) => worklist.test(ask)))).toEqual([]);
  });
}

test("the viewer asks for the slide list once and for no heatmap it cannot have", async ({
  page,
}) => {
  const asked = asksOf(page);
  await page.goto(`/projects/${p07}/slides/${a1}?task=${rt14}&mode=review`);
  await expect(page.getByTestId("slide-stage")).toHaveAttribute("data-state", "ready", {
    timeout: 25_000,
  });
  await settled(page, asked);
  const slideLists = asked.filter((ask) => ask.startsWith("/api/me/slides"));
  const heatmaps = asked.filter((ask) => /\/heatmap$/.test(ask));
  console.log(
    `Viewer: ${asked.length} requests, ${slideLists.length} slide lists, ${heatmaps.length} heatmaps`,
  );
  expect(slideLists).toHaveLength(1);
  expect(heatmaps).toEqual([]);
});

test("result sets with cells ask for a heatmap only when their download menu opens", async ({
  page,
}) => {
  const asked = asksOf(page);
  const heatmaps = () => asked.filter((ask) => /\/heatmap$/.test(ask));
  await page.goto(`/projects/${p07}?tab=slides&sets=${a1}`);
  const download = page.getByTestId("result-set-download").first();
  await expect(download).toBeVisible();
  await settled(page, asked);
  console.log(`Result sets: ${heatmaps().length} heatmaps`);
  expect(heatmaps()).toEqual([]);
  await download.click();
  await expect.poll(() => heatmaps().length).toBe(1);
});

const openings = [
  ["a slide", `/projects/${p07}/slides/${a1}`, 26],
  ["a review task", `/tasks/${rt14}`, 35],
  ["an annotate task", `/tasks/${rt21}`, 28],
] as const;

for (const [name, path, most] of openings) {
  test(`opening ${name} sends no request twice`, async ({ page }) => {
    const asked = asksOf(page);
    await page.goto(path);
    await expect(page.getByTestId("slide-stage")).toHaveAttribute("data-state", "ready", {
      timeout: 25_000,
    });
    await settled(page, asked);
    const sent = asked.filter((ask) => !ask.endsWith("/thumbnail"));
    console.log(`Opening ${name}: ${asked.length} requests, ${sent.length} without thumbnails`);
    expect(repeated(sent)).toEqual([]);
    expect(sent.length).toBeLessThanOrEqual(most);
  });
}

test("an annotate task with several slides asks for their status once", async ({ page }) => {
  const asked = asksOf(page);
  await page.goto(`/tasks/${rt21}`);
  await expect(page.getByTestId("task-progress")).toContainText(/\d+ of ([2-9]|\d\d)/, {
    timeout: 25_000,
  });
  await settled(page, asked);
  expect(asked.filter((ask) => /\/check-status(es)?$/.test(ask))).toEqual([
    `/api/review-tasks/${rt21}/check-statuses`,
  ]);
});
