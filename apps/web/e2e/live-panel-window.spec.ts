import { expect, type Page, test } from "./a11y.ts";

const p07 = "00000000-0000-4000-8003-000000000007";
const rt14 = "00000000-0000-4000-8007-000000000014";
const a1 = "00000000-0000-4000-8005-000000000001";

test.use({ viewport: { width: 1280, height: 800 } });
test.describe.configure({ timeout: 150_000 });

const panel = (page: Page) => page.getByTestId("stage-review-objects");
const row = (page: Page, object: string) =>
  panel(page).locator("[data-list-item]").filter({ hasText: object }).first();

test("the side panel opens in a second window, follows both ways and comes back", async ({
  page,
}) => {
  await page.goto(`/projects/${p07}/slides/${a1}?task=${rt14}&mode=review`);
  await expect(panel(page)).toHaveAttribute("data-ready", "true", { timeout: 40_000 });
  const opening = page.waitForEvent("popup");
  await page.getByRole("button", { name: "Open the panel in a second window" }).click();
  const second = await opening;
  await expect(panel(second)).toHaveAttribute("data-ready", "true", { timeout: 40_000 });
  await expect(page.getByTestId("stage-inspector")).toHaveCount(0);
  const wide = await second.getByTestId("stage-inspector").boundingBox();
  expect(wide?.width).toBe(await second.evaluate(() => window.innerWidth));

  await row(second, "T4").click();
  await expect(panel(second)).toHaveAttribute("data-current", "T4");

  let asked = 0;
  page.on("request", (request) => {
    if (request.method() === "GET" && /\/decisions$/.test(new URL(request.url()).pathname))
      asked += 1;
  });
  await second.keyboard.press("x");
  await expect(row(second, "T4")).toContainText("disagree");
  await expect.poll(() => asked).toBeGreaterThan(0);

  await second.close({ runBeforeUnload: false });
  await expect(page.getByTestId("stage-inspector")).toBeVisible();
  await expect(panel(page)).toHaveAttribute("data-current", "T4");
  await row(page, "T2").click();
  await expect(panel(page)).toHaveAttribute("data-current", "T2");
});
