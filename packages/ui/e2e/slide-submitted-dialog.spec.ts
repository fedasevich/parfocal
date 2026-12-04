import { expect, test } from "@playwright/test";

const story = (id: string) => `/iframe.html?id=${id}&viewMode=story&globals=a11y.manual:!true`;

test("the next slide shows a skeleton and no counts until its data is there", async ({ page }) => {
  await page.goto(story("components-overlays--slide-submitted-next-loading"));
  const dialog = page.getByRole("dialog", { name: "Slide 3 submitted" });
  await expect(dialog).toBeVisible();
  await expect(dialog.locator('[data-slot="next-slide-loading"]')).toBeVisible();
  await expect(dialog.locator('[data-slot="skeleton-line"]')).toHaveCount(2);
  await expect(dialog.getByText("0 regions, 0 cells")).toHaveCount(0);
  await expect(dialog.getByText("OS-1.bif")).toHaveCount(0);
  await expect(dialog.getByText("Next · slide 4 of 12")).toBeVisible();
});

test("a loaded next slide shows its name and counts", async ({ page }) => {
  await page.goto(story("components-overlays--slide-submitted-with-next"));
  const dialog = page.getByRole("dialog", { name: "Slide 3 submitted" });
  await expect(dialog.getByText("A4 · H&E · folder RT-15")).toBeVisible();
  await expect(dialog.getByText("6 regions, 41 cells · about 11 min")).toBeVisible();
  await expect(dialog.locator('[data-slot="next-slide-loading"]')).toHaveCount(0);
});
