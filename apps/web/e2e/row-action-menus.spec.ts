import { expect, test } from "./a11y.ts";
import { chooseFromSlideMenu } from "./row-menus.ts";

const p07 = "00000000-0000-4000-8003-000000000007";

for (const width of [1280, 1920]) {
  test(`a slide row shows only Open and a menu button side by side at ${width} px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(`/projects/${p07}?tab=slides&as=DH`);
    const row = page.getByTestId("slide-row").filter({ hasText: "tumor_031" });
    await expect(row.getByRole("button", { name: "Open" })).toBeVisible();
    await expect(row.getByRole("button", { name: "File into a folder" })).toHaveCount(0);
    await expect(row.getByRole("button", { name: "Edit", exact: true })).toHaveCount(0);
    const menu = row.getByTestId("slide-row-menu");
    await expect(menu).toBeVisible();
    const a = await menu.boundingBox();
    const b = await row.getByRole("button", { name: "Open" }).boundingBox();
    if (!a || !b) throw new Error("buttons have no box");
    expect(a.x + a.width).toBeLessThanOrEqual(b.x);
    expect(Math.abs(a.y + a.height / 2 - (b.y + b.height / 2))).toBeLessThan(2);
  });
}

test("the slide menu reaches Edit and the move action with the mouse", async ({ page }) => {
  await page.goto(`/projects/${p07}?tab=slides&as=DH`);
  const loose = page.getByTestId("slide-row").filter({ hasText: "tumor_031" });
  await chooseFromSlideMenu(loose, "Edit");
  await expect(page.getByRole("dialog", { name: "Edit slide" })).toBeVisible();
  await page
    .getByRole("dialog", { name: "Edit slide" })
    .getByRole("button", { name: "Cancel" })
    .click();
  await chooseFromSlideMenu(loose, "File into a folder");
  await expect(page.getByRole("dialog", { name: "File into a folder" })).toBeVisible();
});

test("the slide menu reaches Edit and the move action with the keyboard", async ({ page }) => {
  await page.goto(`/projects/${p07}?tab=slides&as=DH`);
  const loose = page.getByTestId("slide-row").filter({ hasText: "tumor_031" });
  await loose.getByTestId("slide-row-menu").focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("menuitem", { name: "Edit" })).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog", { name: "Edit slide" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog", { name: "Edit slide" })).toBeHidden();
  await loose.getByTestId("slide-row-menu").focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("menuitem", { name: "Edit" })).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog", { name: "File into a folder" })).toBeVisible();
});

test("the folder menu holds Upload slides, Edit slides, Rename and Delete", async ({ page }) => {
  await page.goto(`/projects/${p07}?tab=slides&as=DH`);
  const group = page.getByTestId("folder-group").filter({ hasText: "S26-04812" });
  await expect(group.getByRole("button", { name: "Upload slides" })).toHaveCount(0);
  await expect(group.getByRole("button", { name: "Edit slides" })).toHaveCount(0);
  await group.getByTestId("folder-row-menu").click();
  for (const name of ["Upload slides", "Edit slides", "Rename", "Delete"]) {
    await expect(page.getByRole("menuitem", { name })).toBeVisible();
  }
});

test("Outside any folder differs from a folder header by more than its words", async ({ page }) => {
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    await page.goto(`/projects/${p07}?tab=slides&as=DH`);
    const outside = page.locator('[data-testid="folder-group"][data-outside]');
    const folder = page.getByTestId("folder-group").filter({ hasText: "S26-04812" });
    await expect(outside).toHaveCount(1);
    const look = (cell: ReturnType<typeof page.locator>) =>
      cell.locator("td").evaluate((node) => {
        const style = getComputedStyle(node);
        return `${style.backgroundColor}|${style.borderTopStyle}`;
      });
    expect(await look(outside)).not.toEqual(await look(folder));
  }
});
