import { expect, test } from "./a11y.ts";

const p07 = "00000000-0000-4000-8003-000000000007";
const cellsSlide = "00000000-0000-4000-8005-000000000008";
const rt14 = "00000000-0000-4000-8007-000000000014";

test.describe.configure({ timeout: 90_000 });
test.use({ viewport: { width: 1440, height: 900 } });

test("a cell whose crop answers 404 shows its outline shape and is not asked for again", async ({
  page,
}) => {
  await page.addInitScript(
    (id) => sessionStorage.setItem("parfocal.fake.cropless-slides", JSON.stringify([id])),
    cellsSlide,
  );
  const asked = new Map<string, number>();
  const answered = new Map<string, number>();
  page.on("request", (request) => {
    const match = request.url().match(/\/api\/slides\/[^/]+\/cell-crops\/(\d+)/);
    if (match) asked.set(match[1] as string, (asked.get(match[1] as string) ?? 0) + 1);
  });
  page.on("response", (response) => {
    const match = response.url().match(/\/api\/slides\/[^/]+\/cell-crops\/(\d+)/);
    if (match) answered.set(match[1] as string, response.status());
  });
  await page.goto(`/projects/${p07}/slides/${cellsSlide}?task=${rt14}`);
  await expect(page.getByTestId("slide-stage")).toHaveAttribute("data-state", "ready", {
    timeout: 25_000,
  });
  const objects = page.getByTestId("stage-review-objects");
  await expect(objects).toHaveAttribute("data-ready", "true", { timeout: 25_000 });
  await objects.getByRole("button", { name: "Show the cells" }).click();
  const grid = page.getByTestId("stage-cells-grid");
  const second = grid.getByRole("button", { name: /^C2 / });
  const number = (await second.getAttribute("data-crop")) as string;
  await second.click();
  const card = page.getByTestId("object-foot");
  await expect(card).toHaveAttribute("data-object", "C2");
  await expect(card.getByTestId("object-foot-crop-missing")).toBeVisible();
  await expect(card.getByRole("img", { name: "Outline of cell C2" })).toBeVisible();
  const outline = card.getByTestId("object-foot-outline");
  await expect(outline).toBeVisible();
  expect(await outline.locator("path").getAttribute("d")).toMatch(/^M[\d. LM-]+Z$/);
  await card.getByTestId("object-foot-crop-missing").screenshot({
    path: "test-results/object-foot-outline.png",
  });
  await expect(card.getByTestId("object-foot-crop")).toHaveCount(0);
  await expect(page.locator('img[src*="/cell-crops/"]')).toHaveCount(0);
  expect(answered.get(number)).toBe(404);
  const before = asked.get(number) ?? 0;
  expect(before).toBeGreaterThan(0);

  await grid.getByRole("button", { name: /^C1 / }).click();
  await expect(card).toHaveAttribute("data-object", "C1");
  await card.getByRole("button", { name: "Close" }).click();
  await expect(card).toHaveCount(0);
  await second.click();
  await expect(page.getByTestId("object-foot")).toHaveAttribute("data-object", "C2");
  await expect(page.getByTestId("object-foot-crop-missing")).toBeVisible();
  await expect(page.locator('img[src*="/cell-crops/"]')).toHaveCount(0);
  expect(asked.get(number)).toBe(before);
});
