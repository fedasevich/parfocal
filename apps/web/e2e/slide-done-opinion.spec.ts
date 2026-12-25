import { expect, type Page, test } from "./a11y.ts";
import { openLiveReview } from "./live-review.ts";

const p07 = "00000000-0000-4000-8003-000000000007";
const rt14 = "00000000-0000-4000-8007-000000000014";
const cellsSlide = "00000000-0000-4000-8005-000000000008";

test.use({ viewport: { width: 1280, height: 1100 } });

const dialog = (page: Page) => page.getByTestId("submit-dialog");

test("answers in the Submit dialog carry between guided review and the review viewer", async ({
  page,
}) => {
  await page.goto(`/projects/${p07}/slides/${cellsSlide}?task=${rt14}&mode=cells`);
  await expect(page.getByTestId("slide-stage")).toHaveAttribute("data-state", "ready", {
    timeout: 25_000,
  });
  const grid = page.getByTestId("stage-cells-grid");
  await grid.getByRole("button", { name: /Agree with the rest/ }).click();
  await grid.getByRole("button", { name: /Agree with 3/ }).click();
  await expect(page.getByTestId("top-submit")).toBeEnabled();

  const modes = page.getByTestId("live-top-bar").getByTestId("mode-switch");
  await modes.getByRole("radio", { name: "Guided" }).click();
  await expect(page).toHaveURL(/mode=guided/);
  await page
    .getByRole("button", { name: "Got it, start" })
    .click({ timeout: 3_000 })
    .catch(() => undefined);

  await expect(page.getByTestId("guided-ready-card")).toBeVisible({ timeout: 15_000 });
  await page.getByTestId("guided-ready-submit").click();
  await expect(dialog(page)).toBeVisible();
  await expect(dialog(page).getByText("Required", { exact: true })).toHaveCount(1);
  await dialog(page).getByRole("radio", { name: "2" }).click();
  await dialog(page).getByRole("button", { name: "Missed tumor" }).click();
  await dialog(page).getByRole("textbox", { name: "Comment" }).fill("Missed a small deposit");
  await expect(dialog(page).getByRole("radio", { name: "2" })).toBeChecked();
  await page.keyboard.press("Escape");
  await expect(dialog(page)).toHaveCount(0);

  await modes.getByRole("radio", { name: "Review" }).click();
  await expect(page).toHaveURL(/mode=review/);
  await expect(page.getByRole("tab", { name: /^Opinion/ })).toHaveCount(0);
  await page.getByTestId("top-submit").click();
  await expect(dialog(page)).toBeVisible();
  await expect(dialog(page).getByRole("radio", { name: "2" })).toBeChecked();
  await expect(dialog(page).getByRole("button", { name: "Missed tumor" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(dialog(page).getByRole("textbox", { name: "Comment" })).toHaveValue(
    "Missed a small deposit",
  );

  await dialog(page).getByRole("radio", { name: "5" }).click();
  await expect(dialog(page).getByRole("radio", { name: "5" })).toBeChecked();
});

test("the Submit dialog lists what is still not sure and goes to it", async ({ page }) => {
  await openLiveReview(page);
  const panel = page.getByTestId("stage-review-objects");
  const cells = panel.getByRole("button", { name: /^Cells/ });
  await expect(panel).toHaveAttribute("data-current", /.+/);
  const unsure = (await panel.getAttribute("data-current")) ?? "";
  await page.keyboard.press("u");
  await expect(cells).toHaveAccessibleName(/Cells 1 of 3/);
  await page.keyboard.press("k");
  await expect(cells).toHaveAccessibleName(/Cells 2 of 3/);
  await page.keyboard.press("k");
  await page.getByTestId("guided-ready-submit").click();
  const list = dialog(page).locator('[data-slot="unsure-list"]');
  await expect(list).toContainText(`${unsure} is not sure`);
  await list.getByRole("button", { name: `Go to ${unsure}` }).click();
  await expect(dialog(page)).toHaveCount(0);
  await expect(panel).toHaveAttribute("data-current", unsure);
});
