import { expect, test } from "./a11y.ts";

test("the Finished section is folded, opens to five rows, shows all and opens one", async ({
  page,
}) => {
  await page.goto("/my-work?tab=review");
  const toggle = page.getByRole("button", { name: /^Finished\s*7$/ });
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  const rows = page.getByRole("list", { name: "Finished tasks" }).getByRole("button");
  await expect(rows).toHaveCount(5);
  await expect(rows.first()).toContainText("Margin check, batch 6");
  await expect(rows.first()).toContainText("Signed off");
  await expect(rows.nth(1)).toContainText("Submitted");
  await page.waitForTimeout(400);
  await page.screenshot({ path: "test-results/finished-open.png" });
  await page.getByRole("button", { name: "Show all" }).click();
  await expect(rows).toHaveCount(7);
  await expect(page.getByRole("button", { name: "Show all" })).toHaveCount(0);
  await rows.nth(2).click();
  await expect(page).toHaveURL(
    ({ searchParams }) =>
      searchParams.get("task") === "00000000-0000-4000-8009-000000000036" &&
      searchParams.get("mode") === "review",
  );
});

test("the open state is kept on this device", async ({ page }) => {
  await page.goto("/my-work?tab=review");
  await page.getByRole("button", { name: /^Finished/ }).click();
  await page.reload();
  await expect(page.getByRole("button", { name: /^Finished/ })).toHaveAttribute(
    "aria-expanded",
    "true",
  );
});

test("a person with no finished tasks sees no Finished section", async ({ page }) => {
  await page.goto("/my-work?tab=review&as=DH");
  await expect(page.getByText("Your tasks").first()).toBeVisible();
  await expect(page.getByRole("button", { name: /^Finished/ })).toHaveCount(0);
});
