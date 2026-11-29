import { expect, type Page, test } from "./a11y.ts";

const p07 = "00000000-0000-4000-8003-000000000007";
const a1 = "00000000-0000-4000-8005-000000000001";
const rt14 = "00000000-0000-4000-8007-000000000014";

test.use({ viewport: { width: 1440, height: 900 } });

const acceptable = "Is the AI result acceptable for this slide?";
const signWithout = "Would you sign this without changes?";

async function openForm(page: Page) {
  await page.goto(`/projects/${p07}/slides/${a1}?task=${rt14}&mode=review&answers=none`);
  await expect(page.getByTestId("slide-stage")).toHaveAttribute("data-state", "ready", {
    timeout: 20_000,
  });
  await page.getByTestId("stage-inspector").getByRole("tab", { name: "Opinion" }).click();
  const form = page.getByTestId("stage-opinion");
  await expect(form).toBeVisible();
  return form;
}

test("the opinion form says what it is for, marks what is required and picks nothing at first", async ({
  page,
}) => {
  test.setTimeout(90_000);
  const form = await openForm(page);
  await expect(form.locator('[data-slot="form-purpose"]')).toContainText(
    "Submit sends them with your decisions",
  );

  await expect(form.locator('[data-slot="required-mark"]')).toHaveCount(2);
  await expect(form.locator('[data-question="acceptable"]')).toContainText("Required");
  await expect(form.locator('[data-question="sign_unchanged"]')).toContainText("Required");
  await expect(form.locator('[data-question="main_error"]')).toContainText("Optional");
  await expect(form.locator('[data-question="comment"]')).toContainText("Optional");

  const scale = form.getByRole("radiogroup", { name: acceptable });
  for (const name of ["1 unusable", "2 poor", "3 needs edits", "4 good", "5 sign as is"]) {
    await expect(scale.getByRole("radio", { name })).not.toBeChecked();
  }
  for (const name of ["None", "Missed tumor", "False tumor", "Wrong cell types", "Boundaries"]) {
    await expect(form.getByRole("button", { name, exact: true })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
  }
  await expect(form.getByRole("radio", { name: "Yes" })).not.toBeChecked();
  await expect(form.getByRole("radio", { name: "No" })).not.toBeChecked();
  await expect(form.getByRole("textbox", { name: "Comment" })).toHaveValue("");

  const missing = form.locator('[data-slot="still-to-answer"]');
  await expect(missing.locator("li")).toHaveText([
    new RegExp(acceptable.replace("?", "\\?")),
    new RegExp(signWithout.replace("?", "\\?")),
  ]);
  await expect(page.getByTestId("top-submit")).toBeDisabled();
});

test("each answer takes its name off the missing list and a second press clears a choice", async ({
  page,
}) => {
  test.setTimeout(90_000);
  const form = await openForm(page);
  const missing = form.locator('[data-slot="still-to-answer"]');
  await form.getByRole("radio", { name: "4 good" }).click();
  await expect(missing.locator("li")).toHaveCount(1);
  await expect(missing).toContainText(signWithout);
  await form.getByRole("radio", { name: "Yes" }).click();
  await expect(missing).toHaveCount(0);

  const none = form.getByRole("button", { name: "None", exact: true });
  await none.click();
  await expect(none).toHaveAttribute("aria-pressed", "true");
  await none.click();
  await expect(none).toHaveAttribute("aria-pressed", "false");
});
