import { readFile } from "node:fs/promises";
import type { Page } from "@playwright/test";
import { expect, test } from "./a11y.ts";
import { withResearcherRole } from "./persona.ts";

const openRuns = async (page: Page, search = "") => {
  await page.goto(`/ai-runs${search}`);
  await expect(page.getByRole("heading", { name: "AI runs" })).toBeVisible({ timeout: 20_000 });
};

const runModel = (page: Page) => page.getByRole("dialog", { name: "Run a model" });

test("AI runs filter by project and GPU, open a launch in place and in the drawer, and export", async ({
  page,
}) => {
  await withResearcherRole(page);
  await page.goto("/ai-runs");
  await expect(page.getByRole("heading", { name: "AI runs" })).toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole("link", { name: "AI runs" })).toBeVisible();
  const rows = page.getByTestId("ai-run-row");
  await expect(rows).toHaveCount(7);
  await expect(page.getByTestId("ai-runs-totals")).toContainText(
    "only from the projects you can see",
  );

  await page.getByRole("button", { name: "View", exact: true }).click();
  const cost = page.getByRole("menuitemcheckbox", { name: /Cost/ });
  await expect(cost).toHaveAttribute("aria-checked", "false");
  await expect(page.getByRole("columnheader", { name: "Cost" })).toHaveCount(0);
  await cost.click();
  await expect(page.getByRole("columnheader", { name: "Cost" })).toHaveCount(1);
  await page.keyboard.press("Escape");

  await page.getByRole("button", { name: /^Project/ }).click();
  await page.getByRole("option", { name: "Lymph nodes 2026" }).click();
  await expect(rows).toHaveCount(3);

  await page.getByRole("button", { name: "More filters" }).click();
  await page.getByRole("button", { name: /^GPU/ }).click();
  await page.getByRole("option", { name: "L40S" }).click();
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText("Colon cell typer");
  await expect(rows.first()).toContainText("1 of 5 failed");

  await page.getByRole("button", { name: "Show 5 slides" }).click();
  const slides = page.getByTestId("ai-run-slide");
  await expect(slides).toHaveCount(5);
  await expect(slides.nth(3)).toContainText("Slide 4 of 5");
  await expect(slides.first()).toContainText("Out of GPU memory");

  await page.getByRole("button", { name: "Colon cell typer", exact: true }).click();
  const drawer = page.getByTestId("ai-run-drawer");
  await expect(drawer).toBeVisible();
  await expect(drawer).toContainText("4 of 5 done");
  await expect(drawer).toContainText("1 slide failed");
  await expect(drawer.getByTestId("ai-run-drawer-slide")).toHaveCount(5);
  await expect(drawer.getByRole("button", { name: "Retry the failed slide" })).toBeVisible();
  await expect(drawer).toContainText("Used in");
  await drawer.getByRole("button", { name: "Close" }).click();
  await expect(drawer).toBeHidden();

  const saved = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download run list" }).click();
  const download = await saved;
  expect(download.suggestedFilename()).toBe("ai-runs.csv");
  const text = await readFile((await download.path()) ?? "", "utf8");
  expect(text).toContain("Colon cell typer");
  expect(text).not.toContain("Kather");
});

test("AI runs show an empty state when nothing matches and clear the filters", async ({ page }) => {
  await page.goto("/ai-runs");
  const rows = page.getByTestId("ai-run-row");
  await expect(rows).toHaveCount(7, { timeout: 20_000 });
  await page.getByRole("searchbox", { name: "Find a run or slide" }).fill("no such run anywhere");
  await expect(page.getByTestId("ai-runs-no-match")).toContainText(
    "No AI runs match these filters",
  );
  await expect(rows).toHaveCount(0);
  await page.getByTestId("ai-runs-no-match").getByRole("button", { name: "Clear filters" }).click();
  await expect(rows).toHaveCount(7);
  await expect(page.getByRole("searchbox", { name: "Find a run or slide" })).toHaveValue("");
});

test("a person with several projects picks one and lands on Run a model", async ({ page }) => {
  await openRuns(page, "?as=DH");
  await page.getByRole("button", { name: "Run a model" }).click();
  const choices = page.getByRole("menuitem");
  await expect(choices).toHaveCount(2);
  await page.getByRole("menuitem", { name: "Sentinel node AI evaluation" }).click();
  await expect(page).toHaveURL(/\/projects\/[0-9a-f-]+\/run-model$/);
  await expect(runModel(page)).toBeVisible();
});

test("with one project in the filter Run a model opens at once", async ({ page }) => {
  await openRuns(page, "?as=DH");
  await page.getByRole("button", { name: /^Project/ }).click();
  await page.getByRole("option", { name: "Sentinel node AI evaluation" }).click();
  await page.getByRole("button", { name: "Run a model" }).click();
  await expect(page).toHaveURL(/\/projects\/[0-9a-f-]+\/run-model$/);
  await expect(runModel(page)).toBeVisible();
});

test("a person who may not run models finds no button for it", async ({ page }) => {
  await openRuns(page, "?as=JR");
  await expect(page.getByTestId("ai-runs-totals")).toContainText("runs");
  await expect(page.getByRole("button", { name: "Download run list" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Run a model" })).toHaveCount(0);
});

test("the run list download says what it holds, follows the filters and reports failure", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const real = window.fetch.bind(window);
    let refused = false;
    window.fetch = (input, init) => {
      const url = input instanceof Request ? input.url : String(input);
      if (!url.includes("/api/ai-runs/export") || refused) return real(input, init);
      refused = true;
      return Promise.resolve(new Response(null, { status: 500 }));
    };
  });
  await openRuns(page);
  await expect(page.getByTestId("ai-run-row")).toHaveCount(7);
  const button = page.getByRole("button", { name: "Download run list" });

  await page.getByRole("button", { name: /^Project/ }).click();
  await page.getByRole("option", { name: "Lymph nodes 2026" }).click();
  await expect(page.getByTestId("ai-run-row")).toHaveCount(3);
  await button.hover();
  await expect(page.getByText("The 3 runs shown here, one line per slide")).toBeVisible();

  await button.click();
  const failure = page.getByRole("alert").filter({ hasText: "could not be downloaded" });
  await expect(failure).toBeVisible();

  const saved = page.waitForEvent("download");
  await failure.getByRole("button", { name: "Try again" }).click();
  const text = await readFile((await (await saved).path()) ?? "", "utf8");
  expect(text).toContain("Lymph nodes 2026");
  expect(text).not.toContain("InstanSeg");
  await expect(failure).toBeHidden();

  await page.getByRole("searchbox", { name: "Find a run or slide" }).fill("no such run anywhere");
  await expect(page.getByTestId("ai-runs-no-match")).toBeVisible();
  await expect(button).toBeDisabled();
});

test("an empty page offers Run a model", async ({ page }) => {
  await page.addInitScript(() => {
    const real = window.fetch.bind(window);
    window.fetch = async (input, init) => {
      const response = await real(input, init);
      const url = new URL(input instanceof Request ? input.url : String(input), location.href);
      if (!url.pathname.endsWith("/api/ai-runs")) return response;
      const body = (await response.json()) as { totals: Record<string, unknown> };
      return Response.json({
        ...body,
        launches: [],
        totals: { ...body.totals, launches: 0, slides: 0 },
        next_offset: null,
      });
    };
  });
  await openRuns(page, "?as=DH");
  const empty = page.getByTestId("ai-runs-empty");
  await expect(empty.getByRole("button", { name: "Run a model" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Download run list" })).toBeDisabled();
});

const longModel = "Nuclei segmentation and classification for H&E lymph node metastasis";
const longProject = "Multicentre validation of sentinel lymph node metastasis detection 2026";

const withLongNames = (page: Page) =>
  page.addInitScript(
    ([model, project]) => {
      const real = window.fetch.bind(window);
      window.fetch = async (input, init) => {
        const response = await real(input, init);
        const url = new URL(input instanceof Request ? input.url : String(input), location.href);
        if (!url.pathname.endsWith("/api/ai-runs")) return response;
        const body = (await response.json()) as { launches: Record<string, unknown>[] };
        return Response.json({
          ...body,
          launches: body.launches.map((launch) => ({
            ...launch,
            model_title: model,
            project_name: project,
          })),
        });
      };
    },
    [longModel, longProject] as const,
  );

test("an opened run draws a last row only when it has something to say", async ({ page }) => {
  await openRuns(page);
  const rows = page.getByTestId("ai-run-row");
  await expect(rows).toHaveCount(7);
  const end = page.getByTestId("ai-run-end");
  const slides = page.getByTestId("ai-run-slide");

  const index = rows.filter({ hasText: "Similar slides index" });
  await index.getByRole("button", { name: /^Show \d+ slides$/ }).click();
  await expect(slides).toHaveCount(2);
  await expect(end).toHaveCount(0);
  await expect(index.getByRole("link", { name: /cells|regions|Open results/ })).toHaveCount(0);
  await index.getByRole("button", { name: /^Hide \d+ slides$/ }).click();

  const typer = rows.filter({ hasText: "Colon cell typer" });
  await expect(typer.getByRole("link", { name: /cells$/ })).toHaveAttribute("href", /slides/);
  await typer.getByRole("button", { name: "Show 5 slides" }).click();
  await expect(end).toContainText("Used in Colon atlas review, round 2");
  await expect(end.getByRole("button", { name: "Run again" })).toHaveCount(0);
  await typer.getByRole("button", { name: "Hide 5 slides" }).click();

  const outlines = rows.filter({ hasText: "InstanSeg cell outlines" });
  await outlines.getByRole("button", { name: "Show 6 slides" }).click();
  await expect(end).toContainText("Show 1 more slide");
});

test("a run of one slide shows its slide in its own row and needs no opening", async ({ page }) => {
  await openRuns(page);
  const imported = page.getByTestId("ai-run-row").filter({ hasText: "Imported file" });
  await expect(imported.getByRole("button", { name: /slides$/ })).toHaveCount(0);
  await expect(imported.getByRole("link", { name: "Open results" })).toHaveCount(0);
  await expect(imported.getByRole("link", { name: /cells$/ })).toBeVisible();
});

for (const [width, scheme] of [
  [1440, "light"],
  [1440, "dark"],
  [1024, "light"],
  [820, "dark"],
] as const) {
  test(`long names fit the list at ${width} px in ${scheme}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme: scheme });
    await withLongNames(page);
    await openRuns(page);
    await expect(page.getByTestId("ai-run-row").first()).toContainText(longModel);
    const table = page.locator('[data-slot="table-container"]');
    const spare = await table.evaluate((node) => node.scrollWidth - node.clientWidth);
    expect(spare).toBeLessThanOrEqual(1);
  });
}
