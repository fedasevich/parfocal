import { expect, test } from "./a11y.ts";

const dialog = (page: import("@playwright/test").Page) =>
  page.getByRole("dialog", { name: "Settings" });

test("a setting that fails to save goes back and says so", async ({ page }) => {
  await page.goto("/settings/layout");
  const tools = dialog(page).getByRole("radiogroup", { name: "Tools" });
  await expect(tools.getByRole("radio", { name: "Left rail" })).toBeChecked();
  await page.evaluate(() => {
    const send = window.fetch;
    window.fetch = (input, init) => {
      const request = new Request(input, init);
      return request.method === "PUT" && request.url.includes("/api/me/setting-layers")
        ? Promise.resolve(Response.json({}, { status: 500 }))
        : send(input, init);
    };
  });
  await tools.getByRole("radio", { name: "Bottom dock" }).click();
  await expect(page.getByText("The setting was not saved. Try again.")).toBeVisible();
  await expect(tools.getByRole("radio", { name: "Left rail" })).toBeChecked();
});

test("SpaceMouse rotation is kept after a reload", async ({ page }) => {
  await page.goto("/settings/navigation");
  const rotation = dialog(page).getByRole("switch", { name: "SpaceMouse rotation" });
  await rotation.click();
  await page.reload();
  await expect(rotation).toBeChecked();
});
