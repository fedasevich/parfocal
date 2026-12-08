import { expect, type Page, test } from "./a11y.ts";
import { chooseFromSlideMenu } from "./row-menus.ts";

const p07 = "00000000-0000-4000-8003-000000000007";

const rowOf = (page: Page, file: string) => page.getByTestId("slide-row").filter({ hasText: file });

test("an owner moves a selection to another project and sees it there", async ({ page }) => {
  await page.goto(`/projects/${p07}?tab=slides&as=DH`);
  await chooseFromSlideMenu(rowOf(page, "S26-04769_A1"), "Edit");
  const edit = page.getByRole("dialog", { name: "Edit slide" });
  await edit.getByLabel("Label").fill("A1-second");
  await edit.getByRole("button", { name: "Save slide" }).click();
  await expect(edit).toBeHidden();
  const filed = rowOf(page, "S26-04751_A1");
  const loose = rowOf(page, "A1-second");
  await expect(filed).toBeVisible();
  await filed.getByRole("checkbox").click();
  await loose.getByRole("checkbox").click();
  const bar = page.getByTestId("slide-selection-bar");
  await expect(bar.getByText("2 slides selected")).toBeVisible();
  await bar.getByRole("button", { name: "Move to project" }).click();

  const dialog = page.getByRole("dialog", { name: "Move 2 slides to a project" });
  await dialog.getByRole("combobox", { name: "Project" }).click();
  await page.getByRole("option", { name: /^P09/ }).click();
  await expect(dialog.getByTestId("slide-project-move-carried")).toContainText("take their");
  await expect(dialog.getByTestId("slide-project-move-tasks")).toContainText("removed from");
  await dialog.getByRole("button", { name: "Move slides" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByText(/^Moved 2 slides to P09/)).toBeVisible();
  await expect(filed).toHaveCount(0);
  await expect(loose).toHaveCount(0);

  await page
    .getByRole("link", { name: /^Breast TILs, cell typing/ })
    .first()
    .click();
  await page.getByRole("tab", { name: /^Slides/ }).click();
  await expect(rowOf(page, "A1-second")).toBeVisible();
  await expect(rowOf(page, "S26-04751_A1")).toBeVisible();
  await expect(rowOf(page, "LN-0141")).toBeVisible();
});

test("one slide moves from its row menu and a slide with decisions is refused", async ({
  page,
}) => {
  await page.goto(`/projects/${p07}?tab=slides&as=DH`);
  await chooseFromSlideMenu(rowOf(page, "tumor_052"), "Move to project");
  const refused = page.getByRole("dialog", { name: /^Move slide tumor_052/ });
  await refused.getByRole("combobox", { name: "Project" }).click();
  await page.getByRole("option", { name: /^P09/ }).click();
  await expect(refused.getByRole("alert")).toContainText("must move");
  await expect(refused.getByRole("button", { name: "Move slides" })).toBeDisabled();
  await refused.getByRole("button", { name: "Cancel" }).click();

  await chooseFromSlideMenu(rowOf(page, "S26-04769_A1"), "Move to project");
  const dialog = page.getByRole("dialog", { name: /^Move slide A1/ });
  await dialog.getByRole("combobox", { name: "Project" }).click();
  await page.getByRole("option", { name: /^P09/ }).click();
  await dialog.getByRole("button", { name: "Move slides" }).click();
  await expect(rowOf(page, "S26-04769_A1")).toHaveCount(0);
});
