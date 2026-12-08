import { expect, type Page, test } from "./a11y.ts";
import { chooseFromSlideMenu } from "./row-menus.ts";

const p07 = "00000000-0000-4000-8003-000000000007";

const rowOf = (page: Page, file: string) => page.getByTestId("slide-row").filter({ hasText: file });

test("an owner deletes a slide, undoes it, deletes a selection and restores from the list", async ({
  page,
}) => {
  await page.goto(`/projects/${p07}?tab=slides&as=DH`);
  const single = rowOf(page, "S26-04751_A1");
  await expect(single).toBeVisible();

  await chooseFromSlideMenu(single, "Delete slide");
  const dialog = page.getByRole("dialog", { name: /^Delete slide A1/ });
  await expect(dialog).toContainText("You can restore it for 30 days");
  await expect(dialog.getByTestId("slide-delete-tasks")).toContainText("removed from");
  await dialog.getByRole("button", { name: "Delete slide" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(single).toHaveCount(0);
  await expect(page.getByText(/^Deleted A1/)).toBeVisible();

  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.getByText(/^Restored A1/)).toBeVisible();
  await expect(rowOf(page, "S26-04751_A1")).toBeVisible();

  const first = rowOf(page, "S26-04740_A1");
  const second = rowOf(page, "S26-04751_A1");
  await first.getByRole("checkbox").click();
  await second.getByRole("checkbox").click();
  const bar = page.getByTestId("slide-selection-bar");
  await expect(bar.getByText("2 slides selected")).toBeVisible();
  await bar.getByRole("button", { name: "Delete slides" }).click();
  const many = page.getByRole("dialog", { name: "Delete 2 slides?" });
  await many.getByRole("button", { name: "Delete slides" }).click();
  await expect(many).toHaveCount(0);
  await expect(first).toHaveCount(0);
  await expect(second).toHaveCount(0);
  await expect(page.getByTestId("slide-selection-bar")).toHaveCount(0);

  await page.getByRole("button", { name: /^Deleted slides/ }).click();
  const list = page.getByRole("dialog", { name: "Deleted slides" });
  await expect(list.getByTestId("deleted-slide-row")).toHaveCount(2);
  await list.getByRole("button", { name: "Restore A1" }).first().click();
  await expect(list.getByTestId("deleted-slide-row")).toHaveCount(1);
  await list
    .getByRole("button", { name: /^Close/ })
    .last()
    .click();
  await expect(rowOf(page, "S26-04740_A1").or(rowOf(page, "S26-04751_A1"))).toHaveCount(1);
});

test("a slide in a task with decisions is refused with a plain reason", async ({ page }) => {
  await page.goto(`/projects/${p07}?tab=slides&as=DH`);
  await chooseFromSlideMenu(rowOf(page, "tumor_052"), "Delete slide");
  const dialog = page.getByRole("dialog", { name: /^Delete slide tumor_052/ });
  await expect(dialog.getByRole("alert")).toContainText(
    "delete the task first if the slide must go",
  );
  await expect(dialog.getByRole("button", { name: "Delete slide" })).toBeDisabled();
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(rowOf(page, "tumor_052")).toBeVisible();
});

test("a project reviewer gets no delete", async ({ page }) => {
  await page.goto(`/projects/${p07}?tab=slides&as=LM`);
  await expect(page.getByTestId("slide-row").first()).toBeVisible();
  await expect(page.getByTestId("slide-row-menu")).toHaveCount(0);
  await expect(page.getByRole("button", { name: /^Deleted slides/ })).toHaveCount(0);
});
