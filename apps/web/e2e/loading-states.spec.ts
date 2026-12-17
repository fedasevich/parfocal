import { holdApi, releaseApi } from "./hold-api.ts";
import { expect, test } from "./telemetry-capture.ts";

const p07 = "00000000-0000-4000-8003-000000000007";

const rowsOrZones =
  '[data-slot="skeleton-rows"], [data-slot="skeleton-zones"], [data-testid="home-skeleton"], [data-slot="team-skeleton"]';

const screens = [
  {
    name: "Home",
    path: "/",
    skeleton: "Loading your home",
    loaded: /Good (morning|afternoon|evening)/,
  },
  { name: "My work", path: "/my-work", skeleton: "Loading your work", loaded: "To review" },
  {
    name: "the project slides tab",
    path: `/projects/${p07}?tab=slides`,
    skeleton: "Loading",
    loaded: "Sentinel node AI evaluation",
  },
  { name: "Team", path: "/team", skeleton: "Loading Team", loaded: "Who is reviewing what" },
] as const;

for (const screen of screens) {
  test(`${screen.name} shows the progress bar and skeleton rows before its data arrives`, async ({
    page,
  }) => {
    await holdApi(page);
    await page.goto(screen.path);
    await expect(page.getByRole("progressbar", { name: "Loading" })).toBeAttached();
    const skeleton = page.locator(rowsOrZones).first();
    await expect(skeleton).toBeVisible();
    await expect(skeleton).toContainText(screen.skeleton);
    await releaseApi(page);
    await expect(page.locator("main").first()).toContainText(screen.loaded);
    await expect(page.locator(rowsOrZones)).toHaveCount(0);
    await expect(page.getByRole("progressbar", { name: "Loading" })).toHaveCount(0);
  });
}

const topLevelRoutes = [
  "/",
  "/my-work",
  "/team",
  "/search",
  "/admin",
  `/projects/${p07}?tab=slides`,
  `/projects/${p07}?tab=tasks`,
  `/projects/${p07}/upload`,
  `/projects/${p07}/tasks/new`,
];

const waiting = '[data-slot^="skeleton"], [data-testid="boot-loader"]';

for (const path of topLevelRoutes) {
  test(`${path} shows a skeleton or the full screen loader before its data arrives`, async ({
    page,
  }) => {
    await holdApi(page);
    await page.goto(path);
    await expect(page.locator(waiting).first()).toBeVisible();
    await releaseApi(page);
    await expect(page.locator(waiting)).toHaveCount(0);
  });
}

test("a whole page load shows the reticle loader across the full screen", async ({ page }) => {
  await holdApi(page, "/api/me");
  await page.goto("/my-work");
  const loader = page.getByTestId("boot-loader");
  await expect(loader).toBeVisible();
  await expect(loader.getByRole("status")).toContainText("Loading Parfocal");
  await expect(loader.locator('svg[data-slot="brand-mark"]')).toBeVisible();
  await expect(loader.getByText("Parfocal", { exact: true })).toBeVisible();
  const box = await loader.boundingBox();
  const viewport = page.viewportSize();
  expect(box?.width).toBe(viewport?.width);
  expect(box?.height).toBe(viewport?.height);
  await releaseApi(page);
  await expect(loader).toHaveCount(0);
});

test("the admin overview and the project tasks tab show skeletons shaped like their content", async ({
  page,
}) => {
  await holdApi(page, "/api/tenant/overview");
  await page.goto("/admin");
  await expect(page.locator('[data-slot="skeleton-zones"]')).toContainText("Loading the overview");
  await releaseApi(page);
  await expect(page.locator('[data-slot="skeleton-zones"]')).toHaveCount(0);

  await holdApi(page, "/review-tasks");
  await page.goto(`/projects/${p07}?tab=tasks`);
  await expect(page.getByRole("table").locator('[data-slot="skeleton-rows"]')).toContainText(
    "Loading tasks",
  );
  await releaseApi(page);
  await expect(page.locator(rowsOrZones)).toHaveCount(0);
});

test("the project slides tab shows skeleton rows until its slides arrive", async ({ page }) => {
  await holdApi(page, "/me/slides");
  await page.goto(`/projects/${p07}?tab=slides`);
  const table = page.getByRole("table");
  await expect(table.locator('[data-slot="skeleton-rows"]')).toContainText("Loading slides");
  await expect(page.getByTestId("slide-row")).toHaveCount(0);
  await releaseApi(page);
  await expect(page.getByTestId("slide-row").first()).toBeVisible();
  await expect(table.locator('[data-slot="skeleton-rows"]')).toHaveCount(0);
});
