import { round5Tasks } from "../src/study/study-model.ts";
import { expect, test } from "./a11y.ts";
import { answerLastQuestions, walkRound5 } from "./study-round5-walk.ts";

test.use({ viewport: { width: 1440, height: 900 }, actionTimeout: 30_000 });

const reviewSlide = "00000000-0000-4000-8005-000000000001";

const half = Math.ceil(round5Tasks.length / 2);
const parts = [
  { code: "P-HALF", from: 0, to: half },
  { code: "P-REST", from: half, to: round5Tasks.length },
];

for (const { code, from, to } of parts) {
  const last = to === round5Tasks.length;
  test(`a participant who joins by link completes round 5 goals ${from + 1} to ${to}`, async ({
    page,
  }) => {
    test.setTimeout(240_000);
    await page.goto("/study/console");
    await page.getByRole("textbox", { name: "Code to prepare" }).fill(code);
    await page.getByRole("button", { name: "Make a join link" }).click();
    await expect(page.getByTestId("study-prepare-status")).toContainText(`Study ${code} is ready.`);
    await page.goto(await page.getByTestId("study-join-link").inputValue());
    await expect(page.getByTestId("study-code")).toHaveText(code);

    await walkRound5(
      page,
      {
        code,
        reviewSlideLink: (on) => on.locator(`a[href$="/slides/${reviewSlide}"]`),
        secondSlide: /^A2/,
        studyFolder: "S26-04812",
      },
      to,
      from,
    );
    if (last) {
      await answerLastQuestions(page);
      await expect(page.getByTestId("study-saved")).toHaveText(
        "Your answers are saved. You can close this tab now.",
      );
    }

    const records = await page.evaluate(() => {
      const state = JSON.parse(localStorage.getItem("parfocal.study") ?? "{}") as {
        sessions: { tasks: { id: string; success: boolean }[] }[];
      };
      return state.sessions.at(-1)?.tasks.map((task) => [task.id, task.success]) ?? [];
    });
    expect(records).toEqual(round5Tasks.slice(from, to).map((task) => [task.id, true]));
  });
}
