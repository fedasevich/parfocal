import { expect, type Page, test } from "./a11y.ts";

const rt15 = "00000000-0000-4000-8007-000000000015";
const a2 = "00000000-0000-4000-8005-000000000002";

const cards = (page: Page) => page.locator('[data-slot="thread-card"]');

test("a blinded task's seeded threads show in the Comments tab, open and resolved", async ({
  page,
}) => {
  await page.goto(`/tasks/${rt15}/comments?slide=${a2}&as=AK`);
  await expect(page.getByRole("radio", { name: "Open 1" })).toBeChecked({ timeout: 15_000 });
  await expect(page.getByRole("radio", { name: "Resolved 1" })).toBeVisible();
  await expect(cards(page)).toHaveCount(1);
  await expect(cards(page).first()).toContainText("Is this unsure zone worth a second look?");
  await page.getByRole("radio", { name: "Resolved 1" }).click();
  await expect(cards(page)).toHaveCount(1);
  await expect(cards(page).first()).toContainText("The rim here is out of focus");
  await expect(cards(page).first()).toContainText("Resolved");
});

test("a seeded thread opens with its mention and reply", async ({ page }) => {
  await page.goto(`/tasks/${rt15}/comments?slide=${a2}&thread=T7&as=AK`);
  const thread = page.getByRole("complementary", { name: "Side panel" });
  await expect(thread).toBeVisible({ timeout: 15_000 });
  await expect(thread).toContainText("@Anna Kopecká");
  await expect(thread).toContainText("the cells at the edge are crowded");
});
