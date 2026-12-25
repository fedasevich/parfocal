import { readFile } from "node:fs/promises";
import { expect, type Page, test } from "./a11y.ts";
import { holdApi, releaseApi } from "./hold-api.ts";

const p07 = "00000000-0000-4000-8003-000000000007";
const annotateTask = "00000000-0000-4000-8007-000000000021";
const rt09 = "00000000-0000-4000-8007-000000000009";

const dataFileNames = [
  "annotations.geojson",
  "annotations.json",
  "decisions.csv",
  "first-reads.csv",
  "objects.csv",
];

const savedAs = async (page: Page, click: () => Promise<void>) => {
  const download = page.waitForEvent("download");
  await click();
  return (await download).suggestedFilename();
};

const zippedNames = async (page: Page, click: () => Promise<void>) => {
  const download = page.waitForEvent("download");
  await click();
  const file = await download;
  expect(file.suggestedFilename()).toBe("evaluation-data-files.zip");
  const bytes = await readFile(String(await file.path()));
  expect(bytes.readUInt32LE(0)).toBe(0x04034b50);
  expect(bytes.readUInt16LE(bytes.length - 12)).toBe(dataFileNames.length);
  return dataFileNames.filter((name) => bytes.includes(Buffer.from(name)));
};

test("a signed off task row menu offers the report and the data files beside Evaluation", async ({
  page,
}) => {
  await page.goto(`/projects/${p07}?tab=tasks&as=DH`);
  const row = page.getByTestId("task-row").filter({ hasText: "RT-09" });
  await expect(row).toContainText("Signed off");
  const more = row.getByRole("button", { name: "More actions for RT-09" });
  await more.click();
  await expect(page.getByRole("menuitem", { name: "Evaluation", exact: true })).toBeVisible();
  await expect(page.getByRole("menuitem", { name: "Disagreements" })).toBeVisible();
  expect(
    await savedAs(page, () =>
      page.getByRole("menuitem", { name: "Evaluation report, PDF" }).click(),
    ),
  ).toBe("report.pdf");
  await expect(page.getByText("report.pdf saved to Downloads")).toBeVisible();

  for (const name of dataFileNames) {
    await more.click();
    await page.getByRole("menuitem", { name: "Data files" }).click();
    expect(
      await savedAs(page, () => page.getByRole("menuitem", { name: `Download ${name}` }).click()),
    ).toBe(name);
  }

  await more.click();
  await page.getByRole("menuitem", { name: "Data files" }).click();
  expect(
    await zippedNames(page, () =>
      page.getByRole("menuitem", { name: "Download all 5 files" }).click(),
    ),
  ).toEqual(dataFileNames);
  await expect(page.getByText("5 files saved to Downloads")).toBeVisible();
});

test("a task that is still in review has no dataset, report or data files in its row menu", async ({
  page,
}) => {
  await page.goto(`/projects/${p07}?tab=tasks&as=DH`);
  const open = page
    .getByTestId("task-row")
    .filter({ hasText: /RT-\d+/ })
    .filter({ hasText: /In review|Assigned/ })
    .first();
  await expect(open).toBeVisible();
  await open.getByTestId("task-row-menu").click();
  await expect(page.getByRole("menuitem", { name: "Evaluation", exact: true })).toBeVisible();
  await expect(page.getByRole("menuitem", { name: "Dataset" })).toHaveCount(0);
  await expect(page.getByRole("menuitem", { name: "Evaluation report, PDF" })).toHaveCount(0);
  await expect(page.getByRole("menuitem", { name: "Data files" })).toHaveCount(0);
});

test("Evaluation keeps the report apart from the data files and downloads each", async ({
  page,
}) => {
  await page.goto(`/tasks/${rt09}/evaluation`);
  const side = page.getByRole("complementary");
  expect(
    await savedAs(page, () => side.getByRole("button", { name: "Download the PDF" }).click()),
  ).toBe("report.pdf");
  for (const name of dataFileNames) {
    expect(
      await savedAs(page, () => side.getByRole("button", { name: `Download ${name}` }).click()),
    ).toBe(name);
  }
  expect(
    await zippedNames(page, () =>
      side.getByRole("button", { name: "Download all 5 files" }).click(),
    ),
  ).toEqual(dataFileNames);
});

test("the Review tasks tab searches and filters by status", async ({ page }) => {
  await page.goto(`/projects/${p07}?tab=tasks&as=DH`);
  const rows = page.getByTestId("task-row");
  await expect(rows.filter({ hasText: "RT-14" })).toBeVisible();
  const all = await rows.count();
  expect(all).toBeGreaterThan(1);
  await page.getByRole("searchbox", { name: "Search tasks or reviewers" }).fill("RT-14");
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText("RT-14");
  await page.getByRole("button", { name: "Clear filters" }).click();
  await expect(rows).toHaveCount(all);
  const signed = page.getByRole("button", { name: /^Signed off \d+$/ });
  await signed.click();
  for (const row of await rows.all()) await expect(row).toContainText("Signed off");
  await page
    .getByRole("searchbox", { name: "Search tasks or reviewers" })
    .fill("nothing like this");
  await expect(page.getByTestId("tasks-no-match")).toBeVisible();
});

test("the Dataset page sits inside the app shell", async ({ page }) => {
  await page.goto(`/tasks/${rt09}/dataset`);
  await expect(page.getByTestId("dataset-screen")).toBeVisible();
  await expect(page.getByRole("navigation").first()).toBeVisible();
});

test("the row menu of an annotate task offers its dataset before the task details arrive", async ({
  page,
}) => {
  await holdApi(page, `/api/review-tasks/${annotateTask}`);
  await page.goto(`/projects/${p07}?tab=tasks&as=DH`);
  const row = page.getByTestId("task-row").filter({ hasText: "AT-21" });
  await row.getByTestId("task-row-menu").click();
  await expect(page.getByRole("menuitem", { name: "Dataset" })).toBeVisible();
  await expect(page.getByRole("menuitem", { name: "Evaluation", exact: true })).toHaveCount(0);
  await releaseApi(page);
});

test("a task row gives no status until the states of the task have arrived", async ({ page }) => {
  await holdApi(page, "/states");
  await page.goto(`/projects/${p07}?tab=tasks&as=DH`);
  const row = page.getByTestId("task-row").filter({ hasText: "RT-09" });
  await expect(row).toBeVisible();
  await expect(row).not.toContainText("Assigned");
  await expect(page.getByTestId("tasks-toolbar")).not.toContainText(/Assigned\s*5/);
  await releaseApi(page);
  await expect(row).toContainText("Signed off");
});
