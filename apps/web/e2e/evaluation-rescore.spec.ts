import { expect, test } from "./a11y.ts";

const rt14 = "00000000-0000-4000-8007-000000000014";

test("a second model is scored against the signed final layer and shown beside the first", async ({
  page,
}) => {
  await page.goto(`/tasks/${rt14}/evaluation`);
  await page.getByRole("button", { name: /Score another model/ }).click();
  await expect(page.getByRole("button", { name: "Score against final layer" })).toBeDisabled();

  await page.getByRole("combobox", { name: "Model to score" }).click();
  await page.getByRole("option").first().click();
  await page.getByRole("button", { name: "Score against final layer" }).click();

  const table = page.getByRole("table", { name: "Re-score 1" });
  await expect(table).toBeVisible();
  await expect(table.getByRole("columnheader", { name: "HoVer-NeXt", exact: true })).toBeVisible();
  await expect(
    table.getByRole("columnheader", { name: "PathoSAM + HoVer-NeXt", exact: true }),
  ).toBeVisible();
  const first = table.getByTestId("rescore-row").first();
  const cells = await first.getByRole("cell").allInnerTexts();
  expect(cells).toHaveLength(6);
  expect(cells[3]).not.toBe(cells[0]);
  await expect(page.getByText(/IoU 0.5, distance 4 µm/)).toBeVisible();
});
