import { expect, type Page, test } from "./a11y.ts";

const p07 = "00000000-0000-4000-8003-000000000007";
const cellsSlide = "00000000-0000-4000-8005-000000000008";
const rt14 = "00000000-0000-4000-8007-000000000014";

test.use({ viewport: { width: 1440, height: 900 } });

const acceptable = "Is the AI result acceptable for this slide?";

async function openForm(page: Page) {
  await page.goto(`/projects/${p07}/slides/${cellsSlide}?task=${rt14}&mode=cells&answers=none`);
  await expect(page.getByTestId("slide-stage")).toHaveAttribute("data-state", "ready", {
    timeout: 20_000,
  });
  const grid = page.getByTestId("stage-cells-grid");
  await grid.getByRole("button", { name: /Agree with the rest/ }).click();
  await grid.getByRole("button", { name: /Agree with 3/ }).click();
  const submit = page.getByTestId("top-submit");
  await expect(submit).toBeEnabled();
  await submit.click();
  const dialog = page.getByTestId("submit-dialog");
  await expect(dialog).toBeVisible();
  return dialog;
}

test("the Submit dialog says what it is for, marks what is required and picks nothing at first", async ({
  page,
}) => {
  test.setTimeout(90_000);
  const dialog = await openForm(page);
  await expect(dialog.locator('[data-slot="form-purpose"]')).toContainText(
    "Submit sends them with your decisions",
  );

  await expect(dialog.locator('[data-slot="required-mark"]')).toHaveCount(1);
  await expect(dialog.locator('[data-question="acceptable"]')).toContainText("Required");
  await expect(dialog.locator('[data-question="sign_unchanged"]')).toHaveCount(0);
  await expect(dialog.getByText("Would you sign this without changes?")).toHaveCount(0);
  await expect(dialog.locator('[data-question="main_error"]')).toContainText("Optional");
  await expect(dialog.locator('[data-question="comment"]')).toContainText("Optional");

  const scale = dialog.getByRole("radiogroup", { name: acceptable });
  for (const name of ["1 unusable", "2 poor", "3 needs edits", "4 good", "5 sign as is"]) {
    await expect(scale.getByRole("radio", { name })).not.toBeChecked();
  }
  for (const name of ["None", "Missed tumor", "False tumor", "Wrong cell types", "Boundaries"]) {
    await expect(dialog.getByRole("button", { name, exact: true })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
  }
  await expect(dialog.getByRole("radio", { name: "Yes" })).toHaveCount(0);
  await expect(dialog.getByRole("textbox", { name: "Comment" })).toHaveValue("");

  await expect(dialog.getByTestId("dialog-submit")).toBeDisabled();
});

test("answering the required question enables Submit and a second press clears a choice", async ({
  page,
}) => {
  test.setTimeout(90_000);
  const dialog = await openForm(page);
  const confirm = dialog.getByTestId("dialog-submit");
  await expect(confirm).toBeDisabled();
  await dialog.getByRole("radio", { name: "4 good" }).click();
  await expect(confirm).toBeEnabled();

  const none = dialog.getByRole("button", { name: "None", exact: true });
  await none.click();
  await expect(none).toHaveAttribute("aria-pressed", "true");
  await none.click();
  await expect(none).toHaveAttribute("aria-pressed", "false");
});
