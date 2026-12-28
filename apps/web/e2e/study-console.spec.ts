import { round5Tasks } from "../src/study/study-model.ts";
import { expect, test } from "./a11y.ts";
import { presetRun, walkRound5 } from "./study-round5-walk.ts";

test.use({ viewport: { width: 1440, height: 900 }, actionTimeout: 30_000 });

const code = "P-FAKE";
const reviewSlide = "00000000-0000-4000-8005-000000000001";
const [first, second] = round5Tasks;

test("the console counts a participant's tasks and replays their own styled round 5 screens", async ({
  page,
  context,
}) => {
  test.setTimeout(240_000);
  test.info().annotations.push({
    type: "skip-axe",
    description: "axe cannot enter the sandboxed replay frame",
  });
  await presetRun(page, code);
  await walkRound5(
    page,
    {
      code,
      reviewSlideLink: (on) => on.locator(`a[href$="/slides/${reviewSlide}"]`),
      secondSlide: /^A2/,
      studyFolder: "S26-04812",
    },
    2,
  );
  await expect(page.getByTestId("study-participant")).toHaveAttribute("data-upload", "synced", {
    timeout: 30_000,
  });

  const moderator = await context.newPage();
  await moderator.goto("/study/console");
  await expect(moderator.getByTestId("study-round")).toContainText(
    `Round 5 task set, ${round5Tasks.length} tasks.`,
  );
  await expect(moderator.getByTestId("study-task-list").getByRole("listitem")).toHaveCount(
    round5Tasks.length,
  );
  const row = moderator.locator(`[data-testid="study-participant-row"][data-code="${code}"]`);
  await expect(row).toHaveAttribute("data-done", "2", { timeout: 30_000 });
  await expect(row).toHaveAttribute("data-state", "in-progress");
  await expect(row.getByTestId("study-participant-progress")).toContainText(
    `2 of ${round5Tasks.length} tasks done`,
  );

  await row.getByRole("button", { name: "Replay" }).click();
  const replay = moderator.getByTestId("study-replay-section");
  const close = replay.getByRole("button", { name: "Close the replay" });
  await expect(close).toBeFocused();
  await close.click();
  await expect(row.getByRole("button", { name: "Replay" })).toBeFocused();
  await row.getByRole("button", { name: "Replay" }).click();
  await expect(replay).toHaveAttribute("data-code", code);
  await expect(replay.getByTestId(`replay-chip-${first?.id}`)).toBeVisible();
  await expect(replay.getByTestId(`replay-chip-${second?.id}`)).toBeVisible();

  await replay.getByTestId(`replay-chip-${first?.id}`).click();
  await expect(replay.getByTestId("replay-task")).toContainText(`Task 1 of ${round5Tasks.length}`);
  await expect(replay.getByTestId("replay-goal")).toHaveText(first?.instruction ?? "");
  await replay.getByRole("button", { name: "Next task" }).click();
  await expect(replay.getByTestId("replay-task")).toContainText(`Task 2 of ${round5Tasks.length}`);
  await expect(replay.getByTestId("replay-goal")).toHaveText(second?.instruction ?? "");

  const slider = replay.getByLabel("Replay position");
  const goal = replay.getByTestId("replay-screen").frameLocator("iframe").getByTestId("study-goal");
  for (let step = 1; step <= 15; step += 1) {
    if ((await goal.count()) > 0) break;
    await slider.press("ArrowRight");
  }
  const stage = replay.getByTestId("replay-stage");
  await expect(stage).toHaveAttribute("data-mode", "screen");
  await expect(stage).toHaveAttribute("data-styled", "true");
  await expect(replay.getByTestId("replay-cursor")).toBeVisible();
  await expect(goal).toHaveText(second?.instruction ?? "");
  const goalFont = await goal.evaluate((element) => getComputedStyle(element).fontFamily);
  expect(goalFont).not.toMatch(/^"?Times/);
});
