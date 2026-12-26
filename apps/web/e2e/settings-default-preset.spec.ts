import { expect, type Page, test } from "./a11y.ts";

const p07 = "00000000-0000-4000-8003-000000000007";
const a1 = "00000000-0000-4000-8005-000000000001";
const rt14 = "00000000-0000-4000-8007-000000000014";

const dialog = (page: Page) => page.getByRole("dialog", { name: "Settings" });

const goWithoutReload = (page: Page, to: string) =>
  page.evaluate((url) => {
    window.history.pushState({}, "", url);
    window.dispatchEvent(new PopStateEvent("popstate"));
  }, to);

test("the default display preset is one of your own and a review opens with it", async ({
  page,
}) => {
  const slide = `/projects/${p07}/slides/${a1}`;
  await page.goto(slide);
  await expect(page.getByTestId("slide-stage")).toBeVisible();
  const status = await page.evaluate(async () => {
    const response = await fetch("/api/display-presets", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Faint cells", task_id: null, settings: { opacity: 30 } }),
    });
    return response.status;
  });
  expect(status).toBe(201);
  await goWithoutReload(page, "/settings/ai");
  const group = dialog(page).getByRole("radiogroup", { name: "Default preset" });
  await group.getByRole("radio", { name: "Faint cells" }).click();
  await goWithoutReload(page, `${slide}?task=${rt14}`);
  await page.getByRole("tab", { name: "Display" }).click();
  const panel = page.getByRole("tabpanel", { name: "Display" });
  await expect(panel.getByRole("button", { name: "Faint cells" })).toBeVisible();
});

for (const [name, choose] of [
  ["Confidence shown as", "display"],
  ["Confidence wording", "ai"],
] as const) {
  test(`${name} set to Hidden keeps scores out of a task's review`, async ({ page }) => {
    const review = `/projects/${p07}/slides/${a1}?task=${rt14}&mode=review`;
    await page.goto(review);
    const marks = page.getByTestId("slide-stage").getByText(/^T1( \d+%)?$/);
    await expect(marks.first()).toHaveText(/\d+%/);
    const list = page.getByRole("tabpanel", { name: /Objects/ });
    await expect(list).toContainText(/agree\d+%/);
    await goWithoutReload(page, `/settings/${choose}`);
    await dialog(page)
      .getByRole("radiogroup", { name })
      .getByRole("radio", { name: "Hidden" })
      .click();
    await goWithoutReload(page, review);
    await expect(marks.first()).toHaveText("T1");
    await expect(list).not.toContainText(/agree(\d+%|0\.\d\d)/);
  });
}

test("the pinned slide strip shows in a task's review", async ({ page }) => {
  const review = `/projects/${p07}/slides/${a1}?task=${rt14}&mode=review`;
  await page.goto(review);
  await expect(page.getByTestId("live-top-bar")).toBeVisible();
  const strip = page.getByRole("navigation", { name: "Slides of this folder" });
  await expect(strip).toHaveCount(0);
  await goWithoutReload(page, "/settings/layout");
  await dialog(page).getByRole("switch", { name: "Pinned slide strip" }).click();
  await goWithoutReload(page, review);
  await expect(strip.getByRole("button").nth(1)).toBeVisible();
});
