import { expect, type Page, test } from "./a11y.ts";

const kappaTile = (page: Page) =>
  page.getByText("Cohen's κ, reviewers").first().locator("..").innerText();

const rt14 = "00000000-0000-4000-8007-000000000014";

test("an earlier signed version opens with its stored numbers and a link stays on it", async ({
  page,
  context,
}) => {
  await page.goto(`/tasks/${rt14}/evaluation`);
  await expect(page.getByText(/Evaluation v1 · signed/).first()).toBeVisible();
  await expect(page.getByRole("combobox", { name: "Evaluation version" })).toHaveCount(0);

  await page.goto(`/tasks/${rt14}/evaluation?versions=2`);
  await expect(page.getByText(/Evaluation v2 · signed/).first()).toBeVisible();
  const picker = page.getByRole("combobox", { name: "Evaluation version" });
  await expect(picker).toContainText("Version 2");
  await expect(picker).toContainText("latest");
  const kappaLatest = await kappaTile(page);

  await picker.click();
  await page.getByRole("option", { name: /Version 1/ }).click();
  await expect(page.getByText(/Evaluation v1 · signed/).first()).toBeVisible();
  await expect(page.getByText(/You are looking at version 1, as it was signed/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Preview the PDF" })).toHaveCount(0);
  expect(await kappaTile(page)).not.toBe(kappaLatest);

  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download the PDF" }).click();
  expect((await download).suggestedFilename()).toBe("evaluation_v1_report.pdf");

  await page.getByRole("button", { name: /Compare and share/ }).click();
  await page.getByRole("button", { name: "Read-only link" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: /Make a link/ }).click();
  const field = dialog.getByRole("textbox", { name: "New link" });
  await expect(field).toHaveValue(/\/shared-reports\/\w+$/);
  await expect(dialog.getByRole("listitem").first()).toContainText("Version 1");
  const link = new URL(await field.inputValue());

  const reader = await context.newPage();
  await reader.goto(link.pathname);
  await expect(reader.getByTestId("pinned-version")).toContainText("evaluation version 1");

  await page.getByRole("button", { name: "Close", exact: true }).click();
  await page.getByRole("button", { name: "Back to version 2" }).click();
  await expect(page.getByText(/Evaluation v2 · signed/).first()).toBeVisible();
  await reader.reload();
  await expect(reader.getByTestId("pinned-version")).toContainText("evaluation version 1");
});
