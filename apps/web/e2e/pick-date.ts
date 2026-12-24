import type { Locator, Page } from "@playwright/test";

export const pickDate = async (page: Page, field: Locator, day: RegExp) => {
  await field.click();
  const target = page.getByRole("button", { name: day });
  const next = page.getByRole("button", { name: /next month/i });
  await next.waitFor();
  for (let month = 0; month < 12 && !(await target.isVisible()); month += 1) await next.click();
  await target.click();
};
