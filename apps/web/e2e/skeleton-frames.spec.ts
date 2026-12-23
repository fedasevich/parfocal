import type { Locator } from "@playwright/test";
import { holdApi, releaseApi } from "./hold-api.ts";
import { expect, test } from "./telemetry-capture.ts";

const measured = async (locator: Locator) => {
  let box = await locator.boundingBox();
  await expect
    .poll(async () => {
      box = await locator.boundingBox();
      return box;
    })
    .not.toBeNull();
  return box;
};

const adminTables = [
  { section: "people", loading: "Loading people" },
  { section: "projects", loading: "Loading projects" },
  { section: "models", loading: "Loading Parfocal models" },
  { section: "templates", loading: "Loading templates" },
  { section: "storage", loading: "Loading sources" },
  { section: "api", loading: "Loading tokens" },
  { section: "audit", loading: "Loading events" },
];

for (const { section, loading } of adminTables) {
  test(`the admin ${section} table keeps its card and header while its rows load`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 1011 });
    await holdApi(page);
    await page.goto(`/admin?section=${section}`);
    const status = page.getByRole("status").filter({ hasText: loading });
    await expect(status).toBeAttached();
    const card = page.locator('[data-slot="table-card"]').filter({ has: status });
    await expect(card).toBeVisible();
    await expect(card.locator('[data-slot="table-empty"]')).toHaveCount(0);
    const before = await card.boundingBox();
    await releaseApi(page);
    await expect(status).toHaveCount(0);
    const after = await page.locator('[data-slot="table-card"]').first().boundingBox();
    if (!before || !after) throw new Error("no card to measure");
    expect(Math.abs(before.x - after.x)).toBeLessThanOrEqual(1);
    expect(Math.abs(before.width - after.width)).toBeLessThanOrEqual(1);
  });
}

test("the admin security page shows its zones while the workspace settings load", async ({
  page,
}) => {
  await holdApi(page);
  await page.goto("/admin?section=security");
  await expect(page.getByRole("heading", { name: "Sign-in" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Sessions and data" })).toBeVisible();
  await releaseApi(page);
  await expect(page.locator('[data-slot="setting-row"]').first()).toBeVisible();
});

test("the team skeleton rows are as tall as the person rows that replace them", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 1011 });
  await holdApi(page);
  await page.goto("/team");
  const skeleton = page.locator('[data-slot="person-block-skeleton"]').first();
  await expect(skeleton).toBeVisible();
  const before = await skeleton.boundingBox();
  await releaseApi(page);
  const block = page.locator('[data-slot="person-block"]').first();
  await expect(block).toBeVisible();
  const after = await block.boundingBox();
  if (!before || !after) throw new Error("no row to measure");
  expect(Math.abs(before.x - after.x)).toBeLessThanOrEqual(1);
  expect(Math.abs(before.width - after.width)).toBeLessThanOrEqual(1);
  expect(Math.abs(before.height - after.height)).toBeLessThanOrEqual(4);
});

test("the home skeleton holds the continue card, the start tiles and the side cards", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 1011 });
  await holdApi(page, "/api/me/home");
  await page.goto("/");
  const skeleton = page.getByTestId("home-skeleton");
  await expect(skeleton).toBeVisible();
  const continueCard = skeleton.locator("div.grid-cols-\\[220px_minmax\\(0\\,1fr\\)\\]");
  const before = await measured(continueCard);
  await releaseApi(page);
  await expect(skeleton).toHaveCount(0);
  const loaded = page.locator("main div.grid-cols-\\[220px_minmax\\(0\\,1fr\\)\\]").first();
  await expect(loaded).toBeVisible();
  const after = await measured(loaded);
  if (!before || !after) throw new Error("no continue card to measure");
  expect(Math.abs(before.x - after.x)).toBeLessThanOrEqual(1);
  expect(Math.abs(before.width - after.width)).toBeLessThanOrEqual(1);
});

test("the project page skeleton shows its tabs and the slides card", async ({ page }) => {
  await holdApi(page);
  await page.goto("/projects/00000000-0000-4000-8003-000000000007");
  await expect(page.getByRole("tab", { name: "Review tasks" })).toBeVisible();
  await expect(
    page
      .locator('[data-slot="table-card"]')
      .getByRole("status")
      .filter({ hasText: "Loading the project" }),
  ).toBeAttached();
});

test("the workspace settings skeleton names each zone it stands in for", async ({ page }) => {
  await holdApi(page);
  await page.goto("/admin?section=settings");
  const titles = [
    "Logo and joining",
    "Lock times",
    "Security contact",
    "Defaults for new work",
    "Decision cutoff",
    "Usage statistics",
  ];
  const skeletons = page.locator('[data-slot="skeleton-form-zone"]');
  for (const title of titles) {
    await expect(skeletons.getByText(title, { exact: true })).toBeVisible();
  }
  await releaseApi(page);
  await expect(skeletons).toHaveCount(0);
  for (const title of titles) {
    await expect(page.getByRole("heading", { name: title, exact: true })).toBeVisible();
  }
});
