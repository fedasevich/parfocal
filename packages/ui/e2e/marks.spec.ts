import { expect, test } from "@playwright/test";

test("the badges draw a different mark for each decision and none for an open one", async ({
  page,
}) => {
  await page.goto(
    "/iframe.html?id=components-marks--dots-for-decisions-and-squares-for-classes&viewMode=story&globals=a11y.manual:!true",
  );
  const badges = page.locator("[data-slot=decision-badge]");
  await expect(badges).toHaveCount(4);
  await expect(badges.nth(0).locator("[data-icon-name=check]")).toBeVisible();
  await expect(badges.nth(1).locator("[data-icon-name=close]")).toBeVisible();
  await expect(badges.nth(2)).toHaveText("?");
  await expect(badges.nth(3)).toBeEmpty();
});
