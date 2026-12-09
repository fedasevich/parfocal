import { expect, test } from "./a11y.ts";

const p07 = "00000000-0000-4000-8003-000000000007";
const p03 = "00000000-0000-4000-8003-000000000003";

test("three selected slides open the new task form and Run a model with the same three", async ({
  page,
}) => {
  await page.goto(`/projects/${p07}?tab=slides&as=DH`);
  const rows = page.getByTestId("slide-row");
  await expect(rows.nth(2)).toBeVisible();
  await expect(page.getByTestId("slide-selection-bar")).toHaveCount(0);

  const ids: string[] = [];
  for (const index of [0, 1, 2]) {
    const href = await rows.nth(index).getByTestId("slide-link").getAttribute("href");
    ids.push(new URL(href ?? "", page.url()).pathname.split("/").pop() ?? "");
    await rows.nth(index).getByRole("checkbox").click();
  }
  await expect(page).toHaveURL(/tab=slides/);
  const bar = page.getByTestId("slide-selection-bar");
  await expect(bar.getByText("3 slides selected")).toBeVisible();
  await expect(page.getByTestId("select-all-slides")).toHaveAttribute("aria-checked", "mixed");

  await bar.getByRole("button", { name: "Start a review task" }).click();
  await expect(page).toHaveURL(/tasks\/new/);
  const flow = page.getByTestId("new-task");
  await flow.getByRole("button", { name: "Next" }).click();
  await expect(flow.locator('[aria-current="step"]')).toHaveText(/Slides/);
  for (const name of ["Folder S26-04812", "Folder S26-04769", "Outside any folder"]) {
    await flow.getByRole("button", { name: `Show the slides of ${name}` }).click();
  }
  const listed = flow.locator("[data-slide-id]");
  await expect(listed.first()).toBeVisible();
  const inForm = await listed.evaluateAll((items) =>
    items.map((item) => ({
      id: item.getAttribute("data-slide-id") ?? "",
      on: item.querySelector("[role=checkbox]")?.getAttribute("aria-checked") === "true",
    })),
  );
  const ticked = inForm.filter((item) => item.on).map((item) => item.id);
  expect(ticked.sort()).toEqual([...ids].sort());

  await expect(async () => {
    if (/tasks\/new/.test(page.url())) await page.goBack();
    await expect(page.getByTestId("slide-selection-bar")).toBeVisible({ timeout: 500 });
  }).toPass();
  const again = page.getByTestId("slide-selection-bar");
  await expect(again.getByText("3 slides selected")).toBeVisible();
  await again.getByRole("button", { name: "Run a model" }).click();
  const run = page.getByRole("dialog", { name: "Run a model" });
  await expect(run).toBeVisible();
  await expect(run.getByText("Run on 3 slides")).toBeVisible();
  await expect(run.getByText("The slides you chose are picked.")).toBeVisible();
  const search = decodeURIComponent(new URL(page.url()).search);
  for (const id of ids) expect(search).toContain(id);
});

test("Clear empties the selection and a row's own Open still opens the slide", async ({ page }) => {
  await page.goto(`/projects/${p07}?tab=slides&as=DH`);
  const rows = page.getByTestId("slide-row");
  await rows.nth(0).getByRole("checkbox").click();
  const bar = page.getByTestId("slide-selection-bar");
  await expect(bar.getByText("1 slide selected")).toBeVisible();
  await expect(page).toHaveURL(/tab=slides/);
  await bar.getByRole("button", { name: "Clear" }).click();
  await expect(bar).toHaveCount(0);
  await page.getByTestId("select-all-slides").click();
  await expect(bar).toBeVisible();
  await page.getByTestId("select-all-slides").click();
  await expect(bar).toHaveCount(0);
  await rows.nth(0).getByRole("button", { name: "Open" }).click();
  await expect(page).toHaveURL(/slides\//);
});

test("a click on the 24 px area around a checkbox selects without opening the slide", async ({
  page,
}) => {
  await page.goto(`/projects/${p07}?tab=slides&as=DH`);
  const rows = page.getByTestId("slide-row");
  const bar = page.getByTestId("slide-selection-bar");
  const rowHit = rows.nth(0).locator("label").first();
  const rowBox = await rowHit.boundingBox();
  expect(rowBox?.width ?? 0).toBeGreaterThanOrEqual(24);
  await rowHit.click({ position: { x: 1, y: 1 } });
  await expect(bar.getByText("1 slide selected")).toBeVisible();
  await expect(page).toHaveURL(/tab=slides/);
  await rowHit.click({ position: { x: 1, y: 1 } });
  await expect(bar).toHaveCount(0);
  const headHit = page.locator("thead label").first();
  await headHit.click({ position: { x: 1, y: 1 } });
  await expect(page.getByTestId("select-all-slides")).toHaveAttribute("aria-checked", "true");
  await expect(page).toHaveURL(/tab=slides/);
});

test("a person who cannot start tasks sees the selection count but no actions", async ({
  page,
}) => {
  await page.goto(`/projects/${p03}?tab=slides&as=JR`);
  const rows = page.getByTestId("slide-row");
  await expect(rows.nth(0)).toBeVisible();
  await rows.nth(0).getByRole("checkbox").click();
  const bar = page.getByTestId("slide-selection-bar");
  await expect(bar.getByText("1 slide selected")).toBeVisible();
  await expect(bar.getByRole("button", { name: "Clear" })).toBeVisible();
  await expect(bar.getByRole("button", { name: "Start a review task" })).toHaveCount(0);
  await expect(bar.getByRole("button", { name: "Run a model" })).toHaveCount(0);
});
