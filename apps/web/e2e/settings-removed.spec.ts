import { expect, test } from "./a11y.ts";

const dialog = (page: import("@playwright/test").Page) =>
  page.getByRole("dialog", { name: "Settings" });

const removed: [string, string][] = [
  ["review", "Signature block on reports"],
  ["review", "Preset keys"],
  ["account", "Signature block"],
  ["privacy", "Initials while sharing"],
  ["notifications", "A reviewer submits a slide of my task"],
];

for (const [section, label] of removed) {
  test(`the ${section} settings no longer offer "${label}"`, async ({ page }) => {
    await page.goto(`/settings/${section}`);
    await expect(dialog(page).getByRole("heading", { level: 2 })).toBeVisible();
    await expect(dialog(page).getByText(label, { exact: true })).toHaveCount(0);
  });
}

test("the STAT notice offers only the choices that differ", async ({ page }) => {
  await page.goto("/settings/notifications");
  const stat = dialog(page).getByRole("radiogroup", { name: "A STAT task is given to me" });
  await expect(stat.getByRole("radio")).toHaveText(["Bell", "Quiet"]);
  await expect(stat.getByRole("radio", { name: "Bell" })).toBeChecked();
});
