import { expect, test } from "./a11y.ts";

const p03 = "00000000-0000-4000-8003-000000000003";

test.use({ viewport: { width: 1440, height: 900 } });

const tabs = ["overview", "slides", "tasks"] as const;

for (const tab of tabs) {
  test(`a project viewer sees no New review task or Run a model on the ${tab} tab`, async ({
    page,
  }) => {
    await page.goto(`/projects/${p03}?tab=${tab}&as=JR`);
    const more = page.getByRole("button", { name: "More project actions" });
    await expect(more).toBeVisible({ timeout: 20_000 });
    await more.click();
    await expect(page.getByRole("menuitem", { name: "Project settings" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByText("New review task")).toHaveCount(0);
    await expect(page.getByText("Run a model")).toHaveCount(0);
  });

  test(`a project owner sees New review task and Run a model on the ${tab} tab`, async ({
    page,
  }) => {
    await page.goto(`/projects/${p03}?tab=${tab}&as=LM`);
    const more = page.getByRole("button", { name: "More project actions" });
    await expect(more).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText("New review task").first()).toBeVisible();
    await more.click();
    await expect(page.getByRole("menuitem", { name: "Run a model" })).toBeVisible();
  });
}
