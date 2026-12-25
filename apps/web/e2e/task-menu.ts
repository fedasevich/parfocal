import { expect, type Locator, type Page } from "@playwright/test";

export const chooseFromMenu = async (page: Page, row: Locator, item: string) => {
  await row.getByRole("button", { name: /^More actions for / }).click();
  await page.getByRole("menuitem", { name: item, exact: true }).click();
};

export const menuHas = async (page: Page, row: Locator, item: string) => {
  await row.getByRole("button", { name: /^More actions for / }).click();
  const menu = page.getByRole("menu");
  await expect(menu.getByRole("menuitem").first()).toBeVisible();
  const count = await menu.getByRole("menuitem", { name: item, exact: true }).count();
  await page.keyboard.press("Escape");
  await expect(menu).toHaveCount(0);
  return count > 0;
};
