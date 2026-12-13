import { round5Tasks } from "../src/study/study-model.ts";
import { expect, test } from "./a11y.ts";
import { chooseFromFolderMenu } from "./row-menus.ts";
import { finish, presetRun, startTask, walkRound5 } from "./study-round5-walk.ts";

test.use({ viewport: { width: 1440, height: 900 }, actionTimeout: 30_000 });

const code = "P-FAKE";
const studyProject = "00000000-0000-4000-8003-000000000007";
const rightFolder = "S26-04812";
const wrongFolder = "S26-04769";
const addScans = round5Tasks.findIndex((task) => task.id === "add-scans");

test("add scans starts on the project page, a wrong folder does not count and the right one does", async ({
  page,
}) => {
  test.setTimeout(300_000);
  await presetRun(page, code);
  await walkRound5(
    page,
    {
      code,
      reviewSlideLink: (on) =>
        on.locator('a[href$="/slides/00000000-0000-4000-8005-000000000001"]'),
      secondSlide: /^A2/,
      studyFolder: rightFolder,
    },
    addScans,
  );
  await startTask(page, addScans);
  await expect(page).toHaveURL(new RegExp(`/projects/${studyProject}(\\?|$)`));
  const group = (name: string) => page.getByTestId("folder-group").filter({ hasText: name });

  await chooseFromFolderMenu(group(wrongFolder), "Upload slides");
  await expect(page).toHaveURL(/\/folders\/[^/]+\/upload/);
  await page.waitForTimeout(1_500);
  await expect(page.getByTestId("study-goal")).toBeVisible();
  await expect(page.getByTestId("study-task-done")).toHaveCount(0);

  await page.goBack();
  await expect(group(rightFolder)).toBeVisible();
  await chooseFromFolderMenu(group(rightFolder), "Upload slides");
  await expect(page).toHaveURL(/\/folders\/[^/]+\/upload/);
  await finish(page);
});
