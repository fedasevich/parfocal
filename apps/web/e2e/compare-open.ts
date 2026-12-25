import { expect, type Page } from "@playwright/test";

const project = "00000000-0000-4000-8003-000000000007";
const leftSlide = "00000000-0000-4000-8005-000000000001";
const rightSlide = "00000000-0000-4000-8005-000000000005";
const task = "00000000-0000-4000-8007-000000000014";

export async function openCompare(page: Page) {
  await page.goto(
    `/projects/${project}/slides/${leftSlide}?task=${task}&mode=review&layout=compare&with=${rightSlide}`,
  );
  await expect(page.getByTestId("slide-stage")).toHaveAttribute("data-state", "ready", {
    timeout: 30_000,
  });
  await expect(comparePane(page, "right")).toBeVisible();
}

export const comparePane = (page: Page, side: string) => page.locator(`[data-pane="${side}"]`);

export const stillEngineOn = (page: Page, side: string) =>
  comparePane(page, side).getByTestId("still-engine");

export async function openCompareOptions(page: Page) {
  await page.getByRole("button", { name: "Compare options" }).click();
  return page.getByRole("region", { name: "Compare options" });
}
