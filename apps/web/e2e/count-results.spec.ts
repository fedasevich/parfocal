import type { ReviewTaskDetail } from "@parfocal/api-client";
import { expect, type Page, test } from "./a11y.ts";
import { pageSvg, pdfViewer } from "./pdf-preview-steps.ts";
import { chooseFromMenu, menuHas } from "./task-menu.ts";

const p07 = "00000000-0000-4000-8003-000000000007";
const a1 = "00000000-0000-4000-8005-000000000001";
const pathoSam = "00000000-0000-4000-8006-000000000002";
const together = "00000000-0000-4000-8007-000000000031";
const ownOpen = "00000000-0000-4000-8007-000000000032";
const ownDone = "00000000-0000-4000-8007-000000000033";

test.use({ viewport: { width: 1440, height: 900 } });

async function createTask(page: Page, way: "together" | "own") {
  await page.goto(
    `/projects/${p07}/tasks/new?kind=count&slide=${a1}&resultSet=${pathoSam}&step=reviewers&as=DH`,
  );
  const flow = page.getByTestId("new-task");
  await expect(flow.getByRole("button", { name: /^Remove / })).toHaveCount(1);
  const people = flow.getByRole("combobox", { name: "Who counts" });
  for (const name of ["Lenka Malá", "Simona Marková"]) {
    await people.fill(name);
    await page.getByRole("option", { name: new RegExp(name) }).click();
  }
  await page.keyboard.press("Escape");
  await flow.getByRole("button", { name: "Remove Daniel Hruška" }).click();
  await flow
    .getByRole("radio", { name: way === "own" ? /Each on their own/ : /Together in one count/ })
    .click();
  for (const step of [/What to count/, /How it runs/, /Send/]) {
    await flow.getByRole("button", { name: "Next" }).click();
    await expect(flow.locator('[aria-current="step"]')).toHaveText(step);
  }
  const created = page.waitForResponse(
    (response) => response.request().method() === "POST" && /\/review-tasks$/.test(response.url()),
  );
  await flow.getByRole("button", { name: /^Create and notify/ }).click();
  return (await (await created).json()) as ReviewTaskDetail;
}

async function submitAs(page: Page, initials: string, taskId: string, notCountable?: string) {
  await page.goto(`/tasks/${taskId}/results?as=${initials}`);
  await expect(page.getByTestId("count-results")).toBeVisible();
  const status = await page.evaluate(
    async ([url, reason]) => {
      const response = await fetch(url ?? "", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ not_countable: reason ?? null }),
      });
      return response.status;
    },
    [`/api/review-tasks/${taskId}/slides/${a1}/count/submit`, notCountable],
  );
  expect(status).toBe(200);
}

test("own counts show who has submitted and no number until everyone has", async ({ page }) => {
  test.setTimeout(90_000);
  const task = await createTask(page, "own");
  await page.goto(`/tasks/${task.id}/results?as=DH`);
  const results = page.getByTestId("count-results");
  const row = results.getByTestId("count-slide");
  await expect(row).toContainText("Nobody yet");
  await expect(row).toContainText("Numbers hidden");
  await submitAs(page, "SM", task.id);

  await page.goto(`/tasks/${task.id}/results?as=DH`);
  await expect(row.getByRole("cell").nth(1)).toHaveText("Simona Marková");
  await expect(row.getByRole("cell").nth(2)).toHaveText("Lenka Malá");
  await expect(results).not.toContainText("%");
  await expect(results.getByTestId("count-people")).toHaveCount(0);
  await submitAs(page, "LM", task.id);

  await page.goto(`/tasks/${task.id}/results?as=DH`);
  await expect(results.getByTestId("count-person")).toHaveCount(2);
  await expect(results.getByTestId("count-share").first()).toContainText("%");
  await expect(results.getByTestId("count-pair")).toContainText("Set by hand or near the cutoff");
});

test("a shared count is submitted once for everyone and gives the share with its range", async ({
  page,
}) => {
  test.setTimeout(90_000);
  const task = await createTask(page, "together");
  await page.goto(`/tasks/${task.id}/results?as=DH`);
  const row = page.getByTestId("count-slide");
  await expect(row).toContainText("Not submitted yet");
  await submitAs(page, "LM", task.id);
  await page.goto(`/tasks/${task.id}/results?as=DH`);
  await expect(row).toContainText("Submitted by Lenka Malá");
  await expect(row.getByTestId("count-share")).toContainText(
    /^\d+\.\d%\d+\.\d% to \d+\.\d% with the undefined cells$/,
  );
  const download = page.waitForRequest(/\/count\/table\.csv/);
  await row.getByRole("button", { name: /^Download the table of A1/ }).click();
  await download;

  await row.getByRole("button", { name: "Reopen this count" }).click();
  await expect(row).toContainText("Not submitted yet");
});

test("the finished own counts show the spread, the agreement and how to read it", async ({
  page,
}) => {
  await page.goto(`/tasks/${ownDone}/results?as=DH`);
  const people = page.getByTestId("count-people");
  await expect(people).toContainText(/The mean share is \d+\.\d%/);
  const pairs = page.getByTestId("count-pairs");
  await expect(pairs).toContainText("Kappa leaves out cells that either person kept undefined");
  await expect(pairs).toContainText("Cohen's kappa");
  await expect(pairs.getByTestId("count-pair").first()).toContainText("All cells");
});

test("a slide that could not be counted shows the reason in place of a share", async ({ page }) => {
  test.setTimeout(60_000);
  const task = await createTask(page, "together");
  await submitAs(page, "LM", task.id, "The stain failed");
  await page.goto(`/tasks/${task.id}/results?as=DH`);
  await expect(page.getByTestId("not-countable")).toContainText("The stain failed");
  await expect(page.getByTestId("count-share")).toHaveCount(0);
});

test("the way of counting is locked once someone has counted, and the screen says why", async ({
  page,
}) => {
  await page.goto(`/tasks/${ownOpen}/edit?as=DH`);
  const edit = page.getByTestId("task-edit");
  await expect(edit.getByTestId("count-way-locked")).toContainText(
    "Someone has already changed a count",
  );
  await expect(edit.getByRole("radio", { name: /Together in one count/ })).toBeDisabled();
  await expect(edit.getByRole("textbox", { name: "Start cutoff" })).toBeDisabled();
  await expect(edit.getByRole("region", { name: "Task type" })).toHaveCount(0);
});

test("a new counting task can still change how people count", async ({ page }) => {
  const task = await createTask(page, "together");
  await page.goto(`/tasks/${task.id}/edit?as=DH`);
  const edit = page.getByTestId("task-edit");
  await edit.getByRole("radio", { name: /Each on their own/ }).click();
  await expect(edit.getByRole("status")).toHaveText("1 change: how they count");
  const patch = page.waitForRequest((request) => request.method() === "PATCH");
  await page.getByTestId("task-edit-save").click();
  expect((await patch).postDataJSON()).toEqual({ count: { way: "own", cutoff: 0.2 } });
  await expect(page).toHaveURL(/tab=tasks/);
});

test("the task list names the kind, shows who is done and offers no review pages", async ({
  page,
}) => {
  await page.goto(`/projects/${p07}?tab=tasks&kind=count&as=DH`);
  const rows = page.getByTestId("task-row");
  await expect(rows.first()).toContainText("Counting");
  const done = rows.filter({ hasText: "RT-33" });
  await expect(done).toContainText("Counted");
  await expect(done.getByRole("link", { name: "Sign off" })).toHaveCount(0);
  expect(await menuHas(page, done, "Dataset")).toBe(true);
  for (const item of ["Evaluation", "Disagreements"]) {
    expect(await menuHas(page, done, item)).toBe(false);
  }
  await chooseFromMenu(page, done, "Results");
  await expect(page).toHaveURL(new RegExp(`/tasks/${ownDone}/results`));
});

test("review pages of a counting task point to its results", async ({ page }) => {
  for (const path of ["evaluation", "sign-off", "disagreements"]) {
    await page.goto(`/tasks/${together}/${path}?as=DH`);
    await expect(page.getByTestId("issue-count-task-has-none")).toBeVisible();
  }
  await page.getByRole("button", { name: "See the results" }).click();
  await expect(page.getByTestId("count-results")).toBeVisible();
});

test("a duplicate of a counting task keeps the kind and the way", async ({ page }) => {
  await page.goto(`/projects/${p07}?tab=tasks&kind=count&as=DH`);
  await chooseFromMenu(
    page,
    page.getByTestId("task-row").filter({ hasText: "RT-33" }),
    "Duplicate task",
  );
  const flow = page.getByTestId("new-task");
  await expect(flow.getByRole("heading", { name: "New counting task" })).toBeVisible();
  await expect(page).not.toHaveURL(/copy=/);
  await flow.getByRole("button", { name: "Next" }).click();
  await flow.getByRole("button", { name: "Next" }).click();
  await expect(flow.getByRole("radio", { name: /Each on their own/, checked: true })).toHaveCount(
    1,
  );
});

test("My work names counting and speaks of no review", async ({ page }) => {
  await page.goto("/my-work?tab=review&as=LM");
  const card = page.locator("[data-task-card]").filter({ hasText: "Counting stained cells" });
  await expect(card.first()).toBeVisible();
  await expect(card.first()).not.toContainText("Blind");
  await card.first().locator("[data-list-row]").click();
  await expect(page.getByRole("button", { name: /^(Start|Continue) counting/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /guided review/ })).toHaveCount(0);
});

test("a submitted count is frozen as a dataset with the numbers of the results page", async ({
  page,
}) => {
  test.setTimeout(90_000);
  const task = await createTask(page, "together");
  await page.goto(`/tasks/${task.id}/dataset?as=DH`);
  await expect(page.getByTestId("dataset-refusal")).toContainText("No slide is ready yet");
  await submitAs(page, "LM", task.id);
  await page.goto(`/tasks/${task.id}/results?as=DH`);
  const row = page.getByTestId("count-slide");
  await expect(row.getByTestId("count-share")).toContainText("%");
  const counted = ((await row.getByRole("cell").nth(2).textContent()) ?? "").replace(/\D/g, "");
  await page.getByTestId("count-dataset").click();
  const screen = page.getByTestId("dataset-screen");
  await expect(screen).toContainText("Submitted slides");
  await expect(screen.getByTestId("dataset-count-ai-confirmed")).toContainText(counted);
  await expect(screen).toContainText("Positive");
  await screen.getByTestId("dataset-freeze").click();
  await expect(screen.getByTestId("dataset-versions")).toContainText("1");
  await screen.getByTestId("dataset-version-1-patches").click();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Cut the patches" }).click();
  expect((await download).suggestedFilename()).toMatch(/patches\.zip$/);
  await page.getByRole("button", { name: "Done" }).click();
  await expect(screen.getByTestId("dataset-patch-exports")).toContainText("Of version 1");
});

test("a read-only link shows a count with letters in place of names", async ({ page, context }) => {
  await page.goto(`/tasks/${ownDone}/results?as=DH`);
  await expect(page.getByTestId("count-person").first()).toBeVisible();
  await page.getByRole("button", { name: "Read-only link" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: /Make a link/ }).click();
  const field = dialog.getByRole("textbox", { name: "New link" });
  await expect(field).toHaveValue(/\/shared-reports\/\w+$/);
  const reader = await context.newPage();
  await reader.goto(new URL(await field.inputValue()).pathname);
  const table = reader.getByRole("table", { name: "Stained cells" });
  await expect(table).toContainText("%");
  await expect(table.getByRole("cell", { name: "A", exact: true })).toBeVisible();
  await expect(reader.locator("main")).not.toContainText(/Mal\u00e1|Markov\u00e1/);
});

test("the PDF report of a count opens over its results and downloads", async ({ page }) => {
  await page.goto(`/tasks/${ownDone}/results?as=DH`);
  const share = page.getByTestId("count-person").first().getByTestId("count-share").locator("b");
  await expect(share).toContainText("%");
  await page.getByTestId("count-pdf").click();
  const viewer = pdfViewer(page);
  const first = viewer.getByRole("img", { name: "Page 1 of the report" });
  await expect(first).toBeVisible();
  expect(await pageSvg(first)).toContain((await share.textContent()) ?? "missing");
  const download = page.waitForEvent("download");
  await viewer.getByRole("button", { name: /Download/ }).click();
  expect((await download).suggestedFilename()).toBe("RT-33_count_report.pdf");
  await page.keyboard.press("Escape");
  await expect(viewer).toHaveCount(0);
  await expect(page.getByTestId("count-results")).toBeVisible();
});
