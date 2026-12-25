import { expect, type Page, test } from "./a11y.ts";

const rt14 = "00000000-0000-4000-8007-000000000014";

test.use({ viewport: { width: 1280, height: 900 } });

const bar = (page: Page) => page.getByTestId("cell-type-bar");
const p07 = "00000000-0000-4000-8003-000000000007";
const cellsSlide = "00000000-0000-4000-8005-000000000008";

test("focus mode on the real stage types the current cell by key and the focus key brings the panel back", async ({
  page,
}) => {
  await page.goto(`/projects/${p07}/slides/${cellsSlide}?task=${rt14}&object=C2&focus=true`);
  await expect(page.getByTestId("slide-stage")).toHaveAttribute("data-state", "ready", {
    timeout: 20_000,
  });
  await expect(page.getByTestId("focus-mode")).toBeVisible();
  await expect(page.getByRole("complementary", { name: "Side panel" })).toHaveCount(0);
  await expect(bar(page)).toHaveAttribute("aria-label", "Type for C2");
  const put = page.waitForRequest(
    (request) => request.method() === "PUT" && request.url().includes("/decisions/C2"),
  );
  await page.keyboard.press("k");
  await put;
  await expect(bar(page)).toHaveAttribute("data-chosen", "keep");
  await page.keyboard.press("Control+Backslash");
  await expect(page.getByTestId("focus-mode")).toHaveCount(0);
  await expect(page.getByRole("complementary", { name: "Side panel" })).toBeVisible();
  await expect(page.getByTestId("object-foot")).toHaveAttribute("data-object", "C2");
  await expect(page.getByTestId("object-row-cells")).toContainText("1 of 3 decided");
});
