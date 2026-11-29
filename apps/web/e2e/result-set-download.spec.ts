import { readFile } from "node:fs/promises";
import { expect, type Page, test } from "./a11y.ts";

const p07 = "00000000-0000-4000-8003-000000000007";
const a1 = "00000000-0000-4000-8005-000000000001";

async function saved(page: Page, testId: string) {
  const waiting = page.waitForEvent("download");
  await page.getByTestId(testId).click();
  const download = await waiting;
  const path = await download.path();
  return { name: download.suggestedFilename(), text: await readFile(path, "utf8") };
}

test("Download on a result set row saves the GeoJSON and the CSV", async ({ page }) => {
  await page.goto(`/projects/${p07}?tab=slides&sets=${a1}`);
  const list = page.getByTestId("result-sets");
  await expect(list).toBeVisible();
  const menu = list.getByRole("button", { name: /^Download PathoSAM/ });
  await menu.click();
  const geojson = await saved(page, "result-set-download-geojson");
  expect(geojson.name).toMatch(/\.geojson$/);
  const document = JSON.parse(geojson.text) as {
    properties: { model: string };
    features: { properties: { objectType: string } }[];
  };
  expect(document.properties.model).toBeTruthy();
  expect(document.features[0]?.properties.objectType).toBe("detection");
  await menu.click();
  const table = await saved(page, "result-set-download-csv");
  expect(table.name).toMatch(/\.csv$/);
  expect(table.text.split("\n")[1]).toBe("id,kind,x,y,class,confidence");
});

test("Download in the viewer saves the CSV of a result set", async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto(`/projects/${p07}/slides/${a1}`);
  await expect(page.getByTestId("slide-stage")).toHaveAttribute("data-state", "ready", {
    timeout: 30_000,
  });
  await page.getByTestId("stage-inspector").getByRole("tab", { name: "Display" }).click();
  const toggles = page.getByTestId("result-set-toggles");
  await toggles
    .getByRole("button", { name: /^Download / })
    .first()
    .click();
  await expect(page.getByTestId("result-set-download-png")).toHaveCount(0);
  const table = await saved(page, "result-set-download-csv");
  expect(table.name).toMatch(/\.csv$/);
  await expect(page.getByText(`Saved ${table.name}`)).toBeVisible();
});
