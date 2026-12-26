import type { Page } from "@playwright/test";
import { expect, test } from "./a11y.ts";

test.use({ viewport: { width: 1440, height: 900 } });

const tasks = [
  {
    id: "open",
    title: "Look at your work",
    instruction: "Find what you worked on last.",
    startPath: "/my-work",
  },
  {
    id: "tumor",
    title: "Find the slide",
    instruction: "Open the tumor_044 slide.",
    slide: "tumor_044",
    startPath: "/projects/{project}/slides/{slide}",
  },
];

const susStatement = (page: Page, index: number) =>
  page.getByTestId("study-sus").getByRole("radiogroup").nth(index);

async function begin(page: Page) {
  await page.goto("/study/console");
  await page.getByLabel("Task set JSON").fill(JSON.stringify(tasks));
  await page.getByRole("button", { name: "Save tasks" }).click();
  await page.goto("/study");
  await page.getByRole("button", { name: "I agree and start" }).click();
}

async function startTask(page: Page) {
  const start = page.getByRole("button", { name: "Start task", exact: true });
  await expect(start).toBeEnabled({ timeout: 15_000 });
  await start.click();
}

const records = (page: Page) =>
  page.evaluate(() => {
    const state = JSON.parse(localStorage.getItem("parfocal.study") ?? "{}") as {
      sessions: { tasks: { clicks: number }[] }[];
    };
    return state.sessions.at(-1)?.tasks ?? [];
  });

const done = async (page: Page) => {
  await page.getByRole("button", { name: "I'm done" }).click({ timeout: 20_000 });
  await expect(page.getByTestId("study-review-head")).toBeVisible();
};

test("a reload, a Back press and the task bar lose nothing of a task", async ({ page }) => {
  test.setTimeout(120_000);
  await begin(page);
  await startTask(page);
  await expect(page).toHaveURL(/\/my-work$/);
  await page.getByRole("heading", { level: 1 }).click();
  await page.reload();
  await done(page);
  expect((await records(page))[0]?.clicks).toBe(1);

  await page.getByRole("radio", { name: "5", exact: true }).click();
  await page.getByLabel("What did you dislike?").fill("kept note");
  await page.reload();
  await expect(page.getByLabel("What did you dislike?")).toHaveValue("kept note");
  await expect(page.getByRole("radio", { name: "5", exact: true })).toBeChecked();

  await page.goBack();
  await page.getByRole("button", { name: "Back to the study" }).click();
  await expect(page.getByLabel("What did you dislike?")).toHaveValue("kept note");

  await page.getByRole("button", { name: "Next task" }).click();
  await startTask(page);
  const bar = page.getByTestId("study-task-bar");
  const zoom = page.getByTestId("magnification-bar");
  await expect(zoom).toBeVisible({ timeout: 30_000 });
  await expect
    .poll(async () => {
      const [over, under] = [await zoom.boundingBox(), await bar.boundingBox()];
      return `${over?.y} ${over?.height} above ${under?.y}: ${
        over !== null && under !== null && over.y + over.height <= under.y
      }`;
    })
    .toContain("true");
  await done(page);
  await page.getByRole("radio", { name: "5", exact: true }).click();
  await page.getByRole("button", { name: "Continue" }).click();

  for (let index = 0; index < 10; index += 1) {
    await susStatement(page, index).getByRole("radio", { name: "4" }).click();
  }
  await page.reload();
  await expect(susStatement(page, 9).getByRole("radio", { name: "4" })).toBeChecked();
});

test("a participant who joined by link and closed the tab goes on where they were", async ({
  page,
  context,
}) => {
  test.setTimeout(120_000);
  await page.goto("/study/console");
  await page.getByRole("textbox", { name: "Code to prepare" }).fill("p-shut");
  await page.getByRole("button", { name: "Make a join link" }).click();
  await expect(page.getByTestId("study-prepare-status")).toContainText("Study P-SHUT is ready.");
  const url = await page.getByTestId("study-join-link").inputValue();

  const first = await context.newPage();
  await first.goto(url);
  await first.getByRole("button", { name: "I agree and start" }).click();
  await expect(first.getByTestId("study-goal-big")).toBeVisible();
  await first.close();

  const again = await context.newPage();
  await again.goto(url);
  await expect(again).toHaveURL(/\/study$/);
  await expect(again.getByTestId("study-goal-big")).toBeVisible();
});

const run = "parfocal.study.run";

test("the recording, the give-up count and a finished task survive a reload", async ({ page }) => {
  test.setTimeout(120_000);
  await begin(page);
  await startTask(page);
  await page.getByRole("heading", { level: 1 }).click();
  await page.reload();
  await expect(page.getByTestId("study-task-bar")).toBeVisible();
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          new Promise<number>((resolve) => {
            const open = indexedDB.open("parfocal-study-trace");
            open.onsuccess = () => {
              const all = open.result.transaction("batches").objectStore("batches").getAll();
              all.onsuccess = () => {
                const batches = all.result as { events: { k: string }[] }[];
                resolve(batches.flatMap((b) => b.events).filter((e) => e.k === "click").length);
              };
            };
          }),
      ),
    )
    .toBeGreaterThan(0);

  await page.evaluate((key) => {
    const stored = JSON.parse(sessionStorage.getItem(key) ?? "{}") as { taskStartedAt: number };
    stored.taskStartedAt -= 90_000;
    sessionStorage.setItem(key, JSON.stringify(stored));
  }, run);
  await page.evaluate(() => sessionStorage.removeItem("parfocal.study.task"));
  await page.reload();
  await page.evaluate(() => sessionStorage.removeItem("parfocal.study.task"));
  await page.getByRole("button", { name: "I can't find it" }).click();
  await page.getByRole("radio", { name: "Another reason" }).click();
  await page.getByRole("button", { name: /Continue/ }).click();
  await expect(page.getByTestId("study-review-head")).toBeVisible();
  const clicksAfterDialog = (await records(page))[0]?.clicks;
  expect(clicksAfterDialog).toBe(0);

  await page.evaluate((key) => {
    const stored = JSON.parse(sessionStorage.getItem(key) ?? "{}") as { phase: string };
    stored.phase = "task";
    sessionStorage.setItem(key, JSON.stringify(stored));
  }, run);
  await page.reload();
  await expect(page.getByTestId("study-review-head")).toBeVisible({ timeout: 10_000 });
});

test("the thank you page does not call unsent answers saved", async ({ page }) => {
  await page.addInitScript(() => {
    IDBFactory.prototype.open = () => {
      throw new Error("blocked");
    };
  });
  await page.goto("/study");
  await page.evaluate((key) => {
    localStorage.setItem(
      "parfocal.study.outbox",
      JSON.stringify({ sessions: [], parts: [{ sessionId: "s-lost", index: 0 }] }),
    );
    sessionStorage.setItem(
      key,
      JSON.stringify({
        code: "P-LOST",
        phase: "done",
        sessionId: "s-lost",
        index: 0,
        finalStep: 0,
      }),
    );
    localStorage.setItem(
      "parfocal.study",
      JSON.stringify({
        rounds: [{ number: 1, tasks: [{ id: "a", title: "A", instruction: "Do it" }] }],
        sessions: [
          { id: "s-lost", round: 1, participant: "P-LOST", startedAt: 1, results: [], blocks: [] },
        ],
      }),
    );
  }, run);
  await page.reload();
  await expect(page.getByTestId("study-saved")).toContainText("Keep this tab open");
  await expect(page.getByRole("button", { name: "Send again" })).toBeVisible();
});
