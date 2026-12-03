import { expect, test } from "./a11y.ts";

test.use({ viewport: { width: 1440, height: 900 } });

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    window.localStorage.setItem("parfocal.fake.study-workspace", "on");
  });
});

test("the console outside the study workspace says where results live and switches in one click", async ({
  page,
}) => {
  await page.goto("/study/console");
  const notice = page.getByTestId("study-workspace-notice");
  await expect(notice).toContainText("Study results live in ČVUT · Usability study");
  await page.getByTestId("study-workspace-switch").click();
  await expect(notice).toHaveCount(0);
});

test("the participant page records nothing outside the study workspace until it is switched", async ({
  page,
}) => {
  await page.goto("/study");
  await expect(page.getByTestId("study-workspace-notice")).toBeVisible();
  await expect(page.getByRole("button", { name: "I agree and start" })).toHaveCount(0);
  await page.getByTestId("study-workspace-switch").click();
  await expect(page.getByRole("button", { name: "I agree and start" })).toBeVisible();
  await expect(page.getByTestId("study-workspace-notice")).toHaveCount(0);
});
