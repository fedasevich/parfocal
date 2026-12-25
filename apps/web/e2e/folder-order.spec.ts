import type { Page } from "@playwright/test";
import { expect, test } from "./a11y.ts";

const p07 = "00000000-0000-4000-8003-000000000007";

const groupNames = (page: Page) =>
  page
    .getByTestId("folder-group")
    .evaluateAll((rows) => rows.map((row) => row.getAttribute("data-group") ?? ""));

test("folders can be dragged, moved from the menu, set to start collapsed, and keep working with slide drag", async ({
  page,
}) => {
  await page.goto(`/projects/${p07}?tab=slides&as=DH`);
  await expect(page.getByTestId("folder-group").first()).toBeVisible();
  const initial = await groupNames(page);
  expect(initial.at(-1)).toBe("");
  const first = initial[0];
  const second = initial[1];
  const third = initial[2];
  if (!first || !second || !third) throw new Error("expected at least three folders");

  const folderRow = (name: string) =>
    page.locator(`[data-testid="folder-group"][data-group="${name}"]`);

  await folderRow(second).dragTo(folderRow(first));
  await expect.poll(() => groupNames(page)).toEqual([second, first, third, ...initial.slice(3)]);

  await folderRow(first).getByTestId("folder-row-menu").click();
  await page.getByRole("menuitem", { name: "Move down" }).click();
  await expect(page.getByRole("menu")).toHaveCount(0);
  await expect.poll(() => groupNames(page)).toEqual([second, third, first, ...initial.slice(3)]);

  await folderRow(third).getByTestId("folder-row-menu").click();
  await page.getByRole("menuitemcheckbox", { name: "Start collapsed" }).click();
  await expect(page.getByRole("menu")).toHaveCount(0);
  await expect(
    folderRow(third).getByRole("button", { name: `Folder ${third}`, exact: true, expanded: false }),
  ).toBeVisible();

  await folderRow(third).click();
  await expect(
    folderRow(third).getByRole("button", { name: `Folder ${third}`, exact: true, expanded: true }),
  ).toBeVisible();

  await page.reload();
  await expect(folderRow(second)).toBeVisible();
  expect(await groupNames(page)).toEqual([second, third, first, ...initial.slice(3)]);
  await expect(
    folderRow(third).getByRole("button", { name: `Folder ${third}`, exact: true, expanded: false }),
  ).toBeVisible();
  await expect(
    folderRow(second).getByRole("button", {
      name: `Folder ${second}`,
      exact: true,
      expanded: true,
    }),
  ).toBeVisible();

  const outside = page.locator('[data-testid="folder-group"][data-outside]');
  await expect(outside).toBeVisible();
  await expect(outside).not.toHaveAttribute("draggable", "true");
  expect((await groupNames(page)).at(-1)).toBe("");

  const lastFolder = initial.at(-2);
  if (!lastFolder) throw new Error("expected a last folder");
  const looseSlide = page
    .locator('[data-testid="slide-row"][data-filed="false"]')
    .filter({ hasText: "tumor_031" });
  await expect(looseSlide).toBeVisible();
  await looseSlide.dragTo(folderRow(lastFolder));
  await expect(page.getByText(`is now in folder ${lastFolder}`)).toBeVisible();
});
