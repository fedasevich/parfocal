import type { Locator, Page } from "@playwright/test";

export async function chooseFromSlideMenu(row: Locator, item: string) {
  await row.getByTestId("slide-row-menu").click();
  await row.page().getByRole("menuitem", { name: item }).click();
}

export async function chooseFromFirstFolderMenu(page: Page, item: string) {
  await page.getByTestId("folder-row-menu").first().click();
  await page.getByRole("menuitem", { name: item }).click();
}

export async function chooseFromFolderMenu(group: Locator, item: string) {
  await group.getByTestId("folder-row-menu").click();
  await group.page().getByRole("menuitem", { name: item }).click();
}
