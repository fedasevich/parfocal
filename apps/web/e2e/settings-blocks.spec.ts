import { expect, type Page, test } from "./a11y.ts";

const rt15 = "00000000-0000-4000-8007-000000000015";

async function objectsTab(page: Page) {
  await page.goto("/prototype");
  const link = page
    .getByRole("list", { name: "Screens" })
    .getByRole("link", { name: "Full viewer · Objects tab", exact: true });
  const url = new URL((await link.getAttribute("href")) ?? "", page.url());
  url.searchParams.set("task", rt15);
  url.pathname = url.pathname.replace(/\d+$/, "000000000004");
  await page.goto(`${url.pathname}${url.search}`);
  await expect(page.getByText("AI says")).toBeVisible();
}

const blocks = [
  ["Model warnings", "model-warnings"],
  ["Track record block", "track-record"],
  ["Calibration details block", "calibration-details"],
] as const;

test("switching an inspector block off takes it off the task", async ({ page }) => {
  await objectsTab(page);
  const shown = [];
  for (const [name, slot] of blocks) {
    if ((await page.locator(`[data-slot="${slot}"]`).count()) > 0)
      shown.push([name, slot] as const);
  }
  console.log("blocks shown", shown.map(([, slot]) => slot).join(","));
  expect(shown.length).toBeGreaterThan(0);
  await page.goto("/settings/ai");
  for (const [name] of shown) {
    await page.getByRole("dialog", { name: "Settings" }).getByRole("switch", { name }).click();
  }
  await objectsTab(page);
  for (const [, slot] of shown) await expect(page.locator(`[data-slot="${slot}"]`)).toHaveCount(0);
});
