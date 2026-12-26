import { expect, test } from "./a11y.ts";

const rt14 = "00000000-0000-4000-8007-000000000014";
const page14 = `/tasks/${rt14}/evaluation?scene=draft`;

test("the score block joins the report and follows the cutoff", async ({ page }) => {
  await page.goto(page14);
  await page.getByRole("button", { name: "Add it to the report" }).click();
  const block = page.locator('[data-slot="ai-scores"]');
  await expect(block).toContainText("Keep only the regions the AI scores 0.40 or higher");
  await expect(block).toContainText("Reviewers judged 211 of the 412 regions the AI found");
  await expect(block.getByRole("row", { name: /^0.80 and higher 127 / })).toBeVisible();
  await expect(block.getByRole("row", { name: /^Isolated cells 3 Fewer than 20/ })).toBeVisible();

  const slider = page.getByRole("slider", { name: "Lowest AI score to keep" });
  await slider.focus();
  await page.keyboard.press("ArrowRight");
  await expect(block).toContainText("scores 0.41 or higher");

  const field = page.getByRole("textbox", { name: "Lowest AI score to keep" });
  await field.fill("0,8");
  await field.press("Enter");
  await expect(block).toContainText(
    "Keep only the regions the AI scores 0.80 or higher: 95% of them are right, and they still hold 64% of the regions the reviewers confirmed or added.",
  );
  await expect(block.getByRole("columnheader", { name: "Precision at 0.80" })).toBeVisible();
  await field.fill("7");
  await field.press("Enter");
  await expect(field).toHaveValue("0.80");
});

test("a signed report offers no cutoff to move", async ({ page }) => {
  await page.goto(`/tasks/${rt14}/evaluation`);
  await expect(page.getByText(/Evaluation v1 · signed/).first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Add it to the report" })).toHaveCount(0);
  await expect(page.getByRole("slider")).toHaveCount(0);
});
