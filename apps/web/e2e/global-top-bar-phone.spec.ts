import { expect, test } from "./a11y.ts";

const p07 = "00000000-0000-4000-8003-000000000007";
const pages = [
  "/?as=DH",
  `/projects/${p07}?as=DH`,
  "/tasks/00000000-0000-4000-8007-000000000014/regions?as=DH",
];

for (const width of [360, 390]) {
  test(`nothing in the top bar touches anything else at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    for (const path of pages) {
      await page.goto(path);
      const bar = page.locator('[data-slot="top-bar"]');
      await expect(bar.getByRole("button", { name: "Account menu" })).toBeVisible();
      await expect(bar.getByRole("button", { name: /^Notifications/ })).toBeVisible();
      const touching = await bar.evaluate((element) => {
        const boxes = [...element.querySelectorAll("a[href], button")]
          .map((control) => ({ name: control.textContent, box: control.getBoundingClientRect() }))
          .filter(({ box }) => box.width > 0);
        return boxes.flatMap(({ name, box }, index) => {
          const next = boxes[index + 1]?.box.left ?? window.innerWidth;
          return box.right > next + 0.5 ? [name] : [];
        });
      });
      expect(touching, path).toEqual([]);
    }
  });
}

test("New project and Upload are in the side menu of a phone", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/?as=DH");
  await page.getByRole("button", { name: "Show the sidebar" }).click();
  const menu = page.getByRole("navigation", { name: "Main" });
  await expect(menu.getByRole("link", { name: "Upload" })).toBeVisible();
  await menu.getByRole("link", { name: "New project" }).click();
  await expect(page.getByRole("dialog", { name: "New project" })).toBeVisible();
});
