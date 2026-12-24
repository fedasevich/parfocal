import { expect, type Page, test } from "./a11y.ts";

const p07 = "00000000-0000-4000-8003-000000000007";
const a1 = "00000000-0000-4000-8005-000000000001";
const rt14 = "00000000-0000-4000-8007-000000000014";
const slide = `/projects/${p07}/slides/${a1}`;

const places = [
  `${slide}?task=${rt14}&mode=guided`,
  `${slide}?task=${rt14}&mode=review`,
  `/tasks/${rt14}/disagreements`,
  `/tasks/${rt14}/adjudicate`,
  `${slide}?view=confidence`,
];

const scores = /(?<![\d.])(0\.\d\d|1\.00)(?!\d)(?! ?(µm|mm))|\d+% sure|AI score \d|T\d \d+%/g;

async function shownScores(page: Page, url: string) {
  await page.goto(url);
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(1500);
  const text = await page.locator("body").innerText();
  return text.replace(/\s+/g, " ").match(scores) ?? [];
}

test("Hidden keeps every AI score off every screen", async ({ page }) => {
  test.setTimeout(180_000);
  const before = [];
  for (const url of places) before.push((await shownScores(page, url)).length);
  console.log("places with scores before", before);
  expect(before.filter((count) => count > 0).length).toBeGreaterThanOrEqual(3);
  await page.evaluate(() => {
    const key = "parfocal.device-settings";
    const stored = JSON.parse(window.localStorage.getItem(key) ?? "{}") as Record<string, unknown>;
    window.localStorage.setItem(key, JSON.stringify({ ...stored, "display.confidence": "hidden" }));
  });
  for (const url of places) expect(await shownScores(page, url), url).toEqual([]);
});

for (const [choice, expected] of [
  ["word", /\d+% sure/],
  ["color", /(very sure|fairly sure|not very sure|unsure)/],
] as const) {
  test(`Confidence shown as ${choice} changes the Review list`, async ({ page }) => {
    await page.addInitScript((value) => {
      window.localStorage.setItem(
        "parfocal.device-settings",
        JSON.stringify({ "display.confidence": value }),
      );
    }, choice);
    await page.goto(`${slide}?task=${rt14}&mode=review`);
    const list = page.getByRole("tabpanel", { name: /Objects/ });
    await expect(list).toContainText(expected);
    await expect(list).not.toContainText(/0\.\d\d(?! ?[µm])/);
  });
}
