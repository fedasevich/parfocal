import { expect, test } from "@playwright/test";

const story = (id: string) =>
  `/iframe.html?id=components-tablecard--${id}&viewMode=story&globals=theme:light;a11y.manual:!true`;

test("the toolbar, rows and footer share one card and its keyline", async ({ page }) => {
  await page.goto(story("with-toolbar-and-footer"));
  const card = page.locator('[data-slot="table-card"]');
  await expect(card.locator('[data-slot="table-card-toolbar"]')).toBeVisible();
  await expect(card.locator('[data-slot="table-card-footer"]')).toContainText("3 runs");
  const box = await card.boundingBox();
  const toolbarInput = await page.getByRole("textbox", { name: "Find a run" }).boundingBox();
  const firstCell = await page.getByRole("cell", { name: "Colon cell typer" }).boundingBox();
  const firstHead = await page.getByRole("columnheader", { name: "Run" }).boundingBox();
  if (!box || !toolbarInput || !firstCell || !firstHead) throw new Error("no layout");
  expect(firstCell.x).toBe(box.x + 1);
  expect(firstHead.x).toBe(box.x + 1);
  const cellPadding = await page
    .getByRole("cell", { name: "Colon cell typer" })
    .evaluate((cell) => getComputedStyle(cell).paddingLeft);
  expect(cellPadding).toBe("14px");
  expect(Math.round(toolbarInput.x - box.x - 1)).toBe(14);
});

test("loading and empty states sit inside the card under the header", async ({ page }) => {
  await page.goto(story("loading"));
  await expect(page.getByRole("status")).toHaveText("Loading runs");
  await expect(page.getByRole("columnheader", { name: "Run" })).toBeVisible();
  await page.goto(story("empty"));
  await expect(page.locator('[data-slot="table-card"] [data-slot="table-empty"]')).toContainText(
    "No runs match these filters",
  );
});

test("a filling card scrolls its rows under a sticky header", async ({ page }) => {
  await page.goto(story("fill"));
  const container = page.locator('[data-slot="table-container"]');
  const scrolls = await container.evaluate((el) => el.scrollHeight > el.clientHeight);
  expect(scrolls).toBe(true);
  await container.evaluate((el) => el.scrollTo(0, el.scrollHeight));
  await expect(page.getByRole("columnheader", { name: "Run" })).toBeInViewport();
  await expect(page.locator('[data-slot="table-card-footer"]')).toBeInViewport();
});

test("a titled card puts its title and count in a header row", async ({ page }) => {
  await page.goto(story("titled"));
  const header = page.locator('[data-slot="table-card-header"]');
  await expect(header.getByRole("heading", { name: "Projects" })).toBeVisible();
  await expect(header).toContainText("3 active");
});
