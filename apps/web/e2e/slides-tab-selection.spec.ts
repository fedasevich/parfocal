import { expect, test } from "./a11y.ts";

const p07 = "00000000-0000-4000-8003-000000000007";

test("three selected slides open the new task form and Run a model with the same three", async ({
  page,
}) => {
  await page.goto(`/projects/${p07}?tab=slides`);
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
  for (const name of ["Case S26-04812", "Case S26-04769", "Loose slides"]) {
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
  const known = ids.filter((id) => inForm.some((item) => item.id === id));
  expect(known.length).toBeGreaterThanOrEqual(2);
  expect(ticked.sort()).toEqual(known.sort());

  await expect(async () => {
    if (/tasks\/new/.test(page.url())) await page.goBack();
    await expect(page.getByTestId("slide-selection-bar")).toBeVisible({ timeout: 500 });
  }).toPass();
  const again = page.getByTestId("slide-selection-bar");
  await expect(again.getByText("3 slides selected")).toBeVisible();
  await again.getByRole("button", { name: "Run a model" }).click();
  const run = page.getByRole("dialog", { name: "Run a model" });
  await expect(run).toBeVisible();
  await expect(run.getByText(`Run on ${known.length} slides`)).toBeVisible();
  const search = decodeURIComponent(new URL(page.url()).search);
  for (const id of ids) expect(search).toContain(id);
});

test("Clear empties the selection and a row's own Open still opens the slide", async ({ page }) => {
  await page.goto(`/projects/${p07}?tab=slides`);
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
