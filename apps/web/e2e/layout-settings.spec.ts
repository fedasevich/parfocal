import { expect, type Page, test } from "./a11y.ts";

const dialog = (page: Page) => page.getByRole("dialog", { name: "Settings" });
const group = (page: Page, name: string) => dialog(page).getByRole("radiogroup", { name });

test("the pinned slide strip is off by default and stays on after a reload", async ({ page }) => {
  await page.goto("/settings/layout");
  const strip = dialog(page).getByRole("switch", { name: "Pinned slide strip" });
  await expect(strip).not.toBeChecked();
  await strip.click();
  await expect(strip).toBeChecked();
  await page.reload();
  await expect(dialog(page).getByRole("switch", { name: "Pinned slide strip" })).toBeChecked();
});

test("the minimap mode chosen in Settings is still chosen after a reload", async ({ page }) => {
  await page.goto("/settings/layout");
  const never = group(page, "Minimap").getByRole("radio", { name: "Never" });
  await never.click();
  await expect(never).toBeChecked();
  await page.reload();
  await expect(group(page, "Minimap").getByRole("radio", { name: "Never" })).toBeChecked();
});
