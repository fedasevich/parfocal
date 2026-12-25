import { expect, type Page, test } from "./a11y.ts";
import { openLiveReview, submitLiveReview } from "./live-review.ts";

const survey = (page: Page) => page.getByRole("region", { name: "Quick survey" });

async function turnSurveysOn(page: Page) {
  await page.addInitScript(() => {
    window.localStorage.setItem(
      "parfocal.device-settings",
      JSON.stringify({
        surveys_on: true,
        analytics_policy: "on",
        survey_state: {
          sessions: 9,
          susSessionsAtPrompt: 0,
          susNotBefore: 0,
          seqNotBefore: 0,
          seqKindNotBefore: {},
        },
      }),
    );
  });
}

test("no survey covers the slide list or the viewer while someone works", async ({ page }) => {
  test.slow();
  await turnSurveysOn(page);
  await page.goto("/");
  await expect(page.getByRole("main").first()).toBeVisible();
  await page.waitForTimeout(1500);
  await expect(survey(page)).toBeHidden();
  await openLiveReview(page);
  await page.waitForTimeout(1500);
  await expect(survey(page)).toBeHidden();
});

test("submitting a review task offers the survey when surveys are on", async ({ page }) => {
  test.slow();
  await turnSurveysOn(page);
  await openLiveReview(page);
  await expect(survey(page)).toBeHidden();
  await submitLiveReview(page);
  await expect(survey(page)).toBeVisible({ timeout: 10_000 });
});

test("submitting a review task offers no survey when surveys are off", async ({ page }) => {
  test.slow();
  await openLiveReview(page);
  await submitLiveReview(page);
  await page.waitForTimeout(2000);
  await expect(survey(page)).toBeHidden();
});
