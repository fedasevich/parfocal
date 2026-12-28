import { expect, type Page, test } from "./a11y.ts";
import { holdApi, releaseApi } from "./hold-api.ts";
import { signInAs } from "./persona.ts";

const p07 = "00000000-0000-4000-8003-000000000007";
const missingProject = "00000000-0000-4000-8003-0000000000ff";
const missingTask = "00000000-0000-4000-8007-0000000000ff";
const rt14 = "00000000-0000-4000-8007-000000000014";
const a1 = "00000000-0000-4000-8005-000000000001";
const tumor044 = "00000000-0000-4000-8005-000000000005";

test.use({ viewport: { width: 1440, height: 900 } });

const answerWith = (page: Page, part: string, status: number) =>
  page.addInitScript(
    ({ part, status }) => {
      const real = window.fetch.bind(window);
      const state = window as unknown as { broken: boolean; asked: number };
      state.broken = true;
      state.asked = 0;
      window.fetch = async (input, init) => {
        const url = input instanceof Request ? input.url : String(input);
        if (!state.broken || !url.includes(part)) return real(input, init);
        state.asked += 1;
        return new Response("{}", { status, headers: { "content-type": "application/json" } });
      };
    },
    { part, status },
  );

for (const [name, path] of [
  ["upload", `/projects/${missingProject}/upload`],
  ["new review task", `/projects/${missingProject}/tasks/new`],
  ["evaluation", `/tasks/${missingTask}/evaluation`],
  ["disagreements", `/tasks/${missingTask}/disagreements`],
  ["adjudication", `/tasks/${missingTask}/adjudicate`],
  ["sign-off", `/tasks/${missingTask}/sign-off`],
  ["dataset", `/tasks/${missingTask}/dataset`],
  ["comments", `/tasks/${missingTask}/comments`],
] as const) {
  test(`the ${name} address of something missing says so and offers no Try again`, async ({
    page,
  }) => {
    await answerWith(page, "0000000000ff", 404);
    await page.goto(path);
    const failed = page.getByTestId("load-failed");
    await expect(failed).toContainText("It was not found, or you do not have access to it.");
    await expect(failed.getByRole("button", { name: "Try again" })).toHaveCount(0);
    await failed.getByRole("button", { name: "Go home" }).click();
    await expect(page).toHaveURL(/:\d+\/$/);
  });
}

test("a task that cannot load over its slide says so instead of opening for ever", async ({
  page,
}) => {
  await answerWith(page, `/review-tasks/${rt14}`, 500);
  await page.goto(`/projects/${p07}/slides/${a1}?task=${rt14}&mode=review`);
  const failed = page.getByTestId("load-failed");
  await expect(failed).toContainText("The task could not load");
  await page.evaluate(() => {
    (window as unknown as { broken: boolean }).broken = false;
  });
  await failed.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByTestId("slide-stage")).toHaveAttribute("data-state", "ready");
});

test("My work names no counts before it knows them", async ({ page }) => {
  await signInAs(page, "LM");
  await holdApi(page);
  await page.goto("/my-work");
  await expect(page.getByTestId("work-skeleton-list")).toBeVisible();
  const main = page.getByRole("main");
  await expect(main).not.toContainText("0 tasks to review");
  await expect(main.getByRole("tab", { name: "To review" })).toHaveText("To review");
  await releaseApi(page);
  await expect(main).toContainText("1 task to review · 2 tasks to count");
  await expect(main.getByRole("tab", { name: /^To review/ })).toContainText("3");
});

for (const [path, waiting] of [
  ["adjudicate", "Opening the objects to decide"],
  ["sign-off", "Opening the task"],
  ["dataset", "Opening the task"],
] as const) {
  test(`the ${path} page says it is opening while its data is on the way`, async ({ page }) => {
    await holdApi(page);
    await page.goto(`/tasks/${rt14}/${path}`);
    await expect(page.getByRole("status").filter({ hasText: waiting })).toBeVisible();
    await expect(page.getByText("Nothing is queued for you on this task.")).toHaveCount(0);
    await releaseApi(page);
    await expect(page.getByText(waiting)).toHaveCount(0);
  });
}

test("Add a result set takes the focus and gives it back, and counts one object as one", async ({
  page,
}) => {
  await signInAs(page, "DH");
  await page.goto(`/projects/${p07}/slides/${tumor044}?mode=annotate`);
  await expect(page.getByTestId("slide-stage")).toHaveAttribute("data-state", "ready");
  const opener = page.getByTestId("add-result-set");
  await opener.click();
  const panel = page.getByTestId("add-result-set-panel");
  await expect(panel).toBeFocused();
  await page.getByTestId("add-result-file").setInputFiles({
    name: "tumor_044_one_cell_only.csv",
    mimeType: "text/csv",
    buffer: Buffer.from("x,y,class\n1200,800,Tumor\n"),
  });
  await expect(panel.getByTestId("add-result-summary")).toHaveText(
    "1 object, shown in cyan and not saved yet.",
  );
  await expect(panel.getByTitle("tumor_044_one_cell_only.csv")).toBeVisible();
  await panel.getByRole("button", { name: "Change" }).click();
  await expect(panel).toBeFocused();
  await panel.getByTestId("add-result-cancel").click();
  await expect(opener).toBeFocused();
});

const endStudy = async (page: Page) => {
  await page.getByRole("button", { name: "I agree and start" }).click();
  await expect(page.getByTestId("study-goal-big")).toBeVisible();
  await page.evaluate(() => {
    const key = "parfocal.study.run";
    const run = JSON.parse(sessionStorage.getItem(key) ?? "{}") as object;
    sessionStorage.setItem(key, JSON.stringify({ ...run, phase: "done" }));
  });
  await page.reload();
  await expect(page.getByRole("heading", { name: "Thank you!" })).toBeVisible();
};

test("only the moderator's browser offers the next participant on the last study page", async ({
  page,
  browser,
}) => {
  await page.goto("/study/console");
  await page.getByRole("textbox", { name: "Code to prepare" }).fill("p-end");
  await page.getByRole("button", { name: "Make a join link" }).click();
  const url = await page.getByTestId("study-join-link").inputValue();
  const next = { name: "Start the next participant" };
  await page.goto("/study");
  await endStudy(page);
  await expect(page.getByRole("button", next)).toBeVisible();

  const remote = await browser.newContext();
  const participant = await remote.newPage();
  await participant.goto(url);
  await endStudy(participant);
  await expect(participant.getByRole("button", next)).toHaveCount(0);
  await remote.close();
});
