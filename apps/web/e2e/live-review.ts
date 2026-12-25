import { expect, type Page } from "./a11y.ts";

export const reviewTask = "00000000-0000-4000-8007-000000000014";
export const cellsSlide = "00000000-0000-4000-8005-000000000008";

export async function openLiveReview(
  page: Page,
  mode: "guided" | "review" = "guided",
): Promise<void> {
  await page.goto(
    `/projects/00000000-0000-4000-8003-000000000007/slides/${cellsSlide}?task=${reviewTask}&mode=${mode}&answers=none`,
  );
  await expect(page.getByTestId("stage-review-objects")).toHaveAttribute("data-ready", "true", {
    timeout: 25_000,
  });
  if (mode === "guided") await page.getByRole("button", { name: "Got it, start" }).click();
}

export async function submitLiveReview(page: Page): Promise<void> {
  const panel = page.getByTestId("stage-review-objects");
  for (let decided = 1; decided <= 3; decided += 1) {
    await page.keyboard.press("k");
    await expect(panel.getByRole("button", { name: /^Cells/ })).toHaveAccessibleName(
      new RegExp(`Cells ${decided} of 3`),
    );
  }
  await page.getByTestId("guided-ready-card").getByTestId("guided-ready-submit").click();
  const dialog = page.getByTestId("submit-dialog");
  await dialog
    .getByRole("radiogroup", { name: "Is the AI result acceptable for this slide?" })
    .getByRole("radio", { name: "4" })
    .click();
  await dialog.getByTestId("dialog-submit").click();
  await expect(page.getByRole("dialog", { name: /submitted/ })).toBeVisible();
}
