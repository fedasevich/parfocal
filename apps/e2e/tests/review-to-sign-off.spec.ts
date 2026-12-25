import { readFileSync } from "node:fs";
import type { Page } from "@playwright/test";
import { expect, test } from "./harness.ts";
import { projectWithSlide, uploadCells } from "./path-steps.ts";
import { call, idOf, sql } from "./support.ts";

test.use({ viewport: { width: 1440, height: 900 } });

const TASK = "Review to sign-off";

const rows = (statement: string) => sql(statement).split("\n").filter(Boolean);

const guided = (page: Page) => page.getByTestId("stage-review-objects");

async function answerWith(page: Page, key: "3" | "4" | "5"): Promise<string> {
  const object = (await guided(page).getAttribute("data-current")) ?? "";
  await page.keyboard.press(key);
  await expect(guided(page)).not.toHaveAttribute("data-current", object);
  return object;
}

test("a reviewer opens a task from My work, decides, submits, and the signed version holds what was pressed", async ({
  page,
  researcher,
}) => {
  test.setTimeout(300_000);
  const { projectId, slideId } = await projectWithSlide(page, "Review path");
  const setId = await uploadCells(page, projectId, slideId);
  const made = await call(page, "POST", `/api/projects/${projectId}/review-tasks`, {
    name: TASK,
    kind: "review",
    slide_ids: [slideId],
    result_sets: [{ slide_id: slideId, result_set_id: setId }],
    reviewer_ids: [researcher.me],
    split: "everyone",
    scope: { kind: "random-cells", count: 4 },
    blinded: false,
  });
  expect(made.status, JSON.stringify(made.json)).toBe(201);
  const taskId = idOf(made);

  await page.goto("/my-work");
  const task = page.getByRole("list", { name: "Your tasks" }).getByRole("listitem");
  await task.filter({ hasText: TASK }).getByRole("button", { name: "Start", exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/slides/${slideId}\\?.*mode=guided`));
  await expect(guided(page)).toHaveAttribute("data-ready", "true", { timeout: 60_000 });
  await page.getByRole("button", { name: "Got it, start" }).click();

  const certain = await answerWith(page, "5");
  const unsure = await answerWith(page, "3");
  const wrong = (await guided(page).getAttribute("data-current")) ?? "";
  await page.keyboard.press("1");
  await guided(page).getByRole("button", { name: "Artefact", exact: true }).click();
  await guided(page).getByRole("button", { name: /^Next/ }).click();
  await expect(guided(page)).not.toHaveAttribute("data-current", wrong);
  const probable = (await guided(page).getAttribute("data-current")) ?? "";
  await page.keyboard.press("4");

  const stored = () =>
    rows(
      `SELECT 'C' || number || ' ' || value || ' ' || answer || ' ' || array_to_string(reasons, ',') ` +
        `FROM review_decisions WHERE task_id = '${taskId}' ORDER BY number`,
    ).map((line) => line.trim());
  const pressed = [
    `${certain} agree 5`,
    `${unsure} unsure 3`,
    `${wrong} disagree 1 artefact`,
    `${probable} agree 4`,
  ].sort((a, b) => Number.parseInt(a.slice(1), 10) - Number.parseInt(b.slice(1), 10));
  const submitted = () =>
    sql(
      `SELECT count(*) FROM review_assignments WHERE task_id = '${taskId}' AND submitted_at IS NOT NULL`,
    );
  await expect.poll(stored).toEqual(pressed);

  await page.getByTestId("guided-ready-card").getByTestId("guided-ready-submit").click();
  const dialog = page.getByTestId("submit-dialog");
  await dialog
    .getByRole("radiogroup", { name: "Is the AI result acceptable for this slide?" })
    .getByRole("radio", { name: "4" })
    .click();
  expect(submitted()).toBe("0");
  await dialog.getByTestId("dialog-submit").click();
  await expect(page.getByRole("dialog", { name: "Slide 1 submitted" })).toBeVisible();
  expect(submitted()).toBe("1");
  expect(sql(`SELECT answers ->> 'acceptable' FROM opinions WHERE task_id = '${taskId}'`)).toBe(
    "4",
  );
  await page.goto(`/tasks/${taskId}/sign-off`);
  const modal = page.getByRole("dialog", { name: /^Sign off / });
  await expect(modal.getByRole("button", { name: /^Sign with/ })).toBeDisabled();
  await modal.getByRole("button", { name: "Go to" }).click();
  await page
    .getByRole("group", { name: `Your decision on ${wrong}` })
    .getByRole("button", { name: /^Certainly not/ })
    .click();
  await expect
    .poll(() =>
      rows(
        `SELECT 'C' || number || ' ' || value FROM disagreement_decisions WHERE task_id = '${taskId}'`,
      ),
    )
    .toEqual([`${wrong} disagree`]);
  await page.getByRole("button", { name: "Go to sign-off" }).click();
  await modal.getByRole("button", { name: /^Sign with/ }).click();
  await expect(modal.getByText(/Evaluation v1 · signed/)).toBeVisible();

  await modal.getByRole("checkbox", { name: "Evaluation report PDF" }).click();
  await modal.getByRole("checkbox", { name: "Reviewed annotations Parfocal JSON" }).click();
  const download = page.waitForEvent("download");
  await modal.getByRole("button", { name: "Download 1 file" }).click();
  const csv = readFileSync(await (await download).path(), "utf8")
    .trim()
    .split(/\r?\n/);
  const columns = (csv[0] ?? "").split(",");
  const cell = (line: string, name: string) => line.split(",")[columns.indexOf(name)] ?? "";
  const checksum = sql(
    `SELECT checksum FROM evaluation_versions WHERE task_id = '${taskId}' AND signed_by_user_id = '${researcher.me}'`,
  );
  const exported = csv.slice(1).map((line) => ({
    checksum: cell(line, "evaluation_checksum"),
    decided:
      `C${cell(line, "number")} ${cell(line, "decision")} ${cell(line, "answer")} ${cell(line, "reasons")}`.trim(),
  }));
  expect(exported.map((line) => line.decided).sort()).toEqual([...pressed].sort());
  expect(new Set(exported.map((line) => line.checksum))).toEqual(new Set([checksum]));

  const late = await call(
    page,
    "PUT",
    `/api/review-tasks/${taskId}/slides/${slideId}/decisions/${unsure}`,
    { answer: "5" },
  );
  expect(late.json).toMatchObject({ status: 409, code: "task-signed-off" });
  expect(stored()).toEqual(pressed);
});
