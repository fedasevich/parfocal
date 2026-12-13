import { round5Tasks } from "../src/study/study-model.ts";
import { expect, test } from "./a11y.ts";
import { presetRun } from "./study-round5-walk.ts";

test.use({ viewport: { width: 1440, height: 900 }, actionTimeout: 30_000 });

const code = "P-FAKE";
const [first] = round5Tasks;

test("a participant who opens the study again resumes one session and the console shows one replay", async ({
  page,
  context,
}) => {
  test.setTimeout(180_000);
  test.info().annotations.push({
    type: "skip-axe",
    description: "axe cannot enter the sandboxed replay frame",
  });
  await presetRun(page, code);
  await page.goto("/study");
  const sessionSaved = page.waitForResponse(
    (answer) => answer.ok() && /\/api\/me\/study-sessions\/[^/]+$/.test(answer.url()),
  );
  await page.getByRole("button", { name: "I agree and start" }).click();
  const start = page.getByRole("button", { name: "Start task", exact: true });
  await expect(start).toBeEnabled({ timeout: 15_000 });
  const partSaved = page.waitForResponse(
    (answer) => answer.ok() && /\/api\/me\/study-sessions\/[^/]+\/trace\/\d+$/.test(answer.url()),
  );
  await start.click();
  await expect(page.getByTestId("study-goal")).toHaveText(first?.instruction ?? "");
  await Promise.all([sessionSaved, partSaved]);

  const second = await context.newPage();
  await presetRun(second, code);
  await second.goto("/study");
  await expect(second.getByTestId("study-goal-big")).toHaveText(first?.instruction ?? "", {
    timeout: 15_000,
  });
  await expect(second.getByRole("button", { name: "I agree and start" })).toHaveCount(0);
  await second.reload();
  await expect(second.getByTestId("study-goal-big")).toHaveText(first?.instruction ?? "", {
    timeout: 15_000,
  });
  await expect(second.getByTestId("study-participant")).toHaveAttribute("data-upload", "synced", {
    timeout: 30_000,
  });

  const moderator = await context.newPage();
  await moderator.goto("/study/console");
  const rows = moderator.locator(`[data-testid="study-participant-row"][data-code="${code}"]`);
  await expect(rows).toHaveCount(1, { timeout: 30_000 });
  await rows.getByRole("button", { name: "Replay" }).click();
  const replay = moderator.getByTestId("study-replay-section");
  await expect(replay).toHaveAttribute("data-code", code);
  await expect(replay.getByTestId(`replay-chip-${first?.id}`)).toBeVisible();
});
