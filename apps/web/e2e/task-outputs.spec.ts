import { readFile } from "node:fs/promises";
import { expect, type Page, test } from "./a11y.ts";

const p07 = "00000000-0000-4000-8003-000000000007";
const rt09 = "00000000-0000-4000-8007-000000000009";

const dataFileNames = ["annotations.geojson", "annotations.json", "decisions.csv", "objects.csv"];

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

test("a signed off task row offers the report and the data files beside Evaluation", async ({
  page,
}) => {
  await page.goto(`/projects/${p07}?tab=tasks`);
  const row = page.getByTestId("task-row").filter({ hasText: "RT-09" });
  await expect(row).toContainText("Signed off");
  await expect(row.getByRole("link", { name: "Evaluation" })).toBeVisible();
  await expect(row.getByRole("link", { name: "Disagreements" })).toBeVisible();

  const outputs = row.getByTestId("task-outputs");
  expect(await savedAs(page, () => outputs.getByRole("button", { name: "Report" }).click())).toBe(
    "report.pdf",
  );
  await expect(page.getByText("report.pdf saved to Downloads")).toBeVisible();

  await outputs.getByRole("button", { name: "Data files" }).click();
  const list = page.getByRole("dialog", { name: "Data files" });
  await expect(list.getByRole("listitem")).toHaveCount(4);
  await expect(list.getByRole("listitem").first()).toContainText("One line per reviewer answer");
  for (const name of dataFileNames) {
    expect(
      await savedAs(page, () => list.getByRole("button", { name: `Download ${name}` }).click()),
    ).toBe(name);
  }

  expect(
    await zippedNames(page, () =>
      list.getByRole("button", { name: "Download all 4 files" }).click(),
    ),
  ).toEqual(dataFileNames);
  await expect(page.getByText("4 files saved to Downloads")).toBeVisible();
});

test("a task that is still in review has no report or data files on its row", async ({ page }) => {
  await page.goto(`/projects/${p07}?tab=tasks`);
  const open = page
    .getByTestId("task-row")
    .filter({ hasText: /In review|Assigned/ })
    .first();
  await expect(open).toBeVisible();
  await expect(open.getByTestId("task-outputs")).toHaveCount(0);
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
      side.getByRole("button", { name: "Download all 4 files" }).click(),
    ),
  ).toEqual(dataFileNames);
});
