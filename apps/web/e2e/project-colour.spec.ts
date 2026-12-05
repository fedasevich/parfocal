import { expect, test } from "./a11y.ts";

const p07 = "00000000-0000-4000-8003-000000000007";

test("an owner changes the project color in Settings and sees it in the sidebar and after a reload", async ({
  page,
}) => {
  await page.goto(`/projects/${p07}?tab=settings&as=DH`);
  const picker = page.getByTestId("project-colour-picker");
  await expect(picker).toBeVisible();
  await picker.click();
  await expect(page.getByRole("option")).toHaveCount(12);
  await page.getByRole("option", { name: "Teal" }).click();

  const tealRgb = "rgb(45, 212, 191)";
  await expect(picker).toContainText("Teal");
  await expect(page.getByTestId("project-colour-swatch")).toHaveCSS("background-color", tealRgb);
  const sideLink = page
    .getByRole("navigation", { name: "Main" })
    .getByRole("link", { name: /Sentinel node AI evaluation/ });
  await expect(sideLink.locator("i")).toHaveCSS("background-color", tealRgb);

  await page.reload();
  await expect(page.getByTestId("project-colour-picker")).toContainText("Teal");
  await expect(page.getByTestId("project-colour-swatch")).toHaveCSS("background-color", tealRgb);
  await expect(
    page
      .getByRole("navigation", { name: "Main" })
      .getByRole("link", { name: /Sentinel node AI evaluation/ })
      .locator("i"),
  ).toHaveCSS("background-color", tealRgb);
});
