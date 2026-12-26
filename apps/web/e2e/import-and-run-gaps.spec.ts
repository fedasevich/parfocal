import type { Page } from "@playwright/test";
import { expect, test } from "./a11y.ts";
import { withResearcherRole } from "./persona.ts";

const p07 = "00000000-0000-4000-8003-000000000007";
const oldRun = "00000000-0000-4000-8000-0000000b0129";

async function withManyRuns(page: Page, count: number) {
  await page.addInitScript((total) => {
    const real = window.fetch.bind(window);
    window.fetch = async (input, init) => {
      const url = new URL(input instanceof Request ? input.url : String(input), location.href);
      if (!url.pathname.endsWith("/api/ai-runs")) return real(input, init);
      const limit = Number(url.searchParams.get("limit") ?? 25);
      if (limit > 100) return Response.json({}, { status: 422 });
      const answer = await real(`${url.origin}/api/ai-runs`);
      const body = (await answer.json()) as {
        launches: { id: string }[];
        totals: { launches: number };
        next_offset: number | null;
      };
      const every = Array.from({ length: total }, (_, index) => ({
        ...body.launches[0],
        id: `00000000-0000-4000-8000-0000000b${String(index).padStart(4, "0")}`,
        name: `Run number ${index}`,
        status: "done",
      }));
      const wanted = url.searchParams.get("launch_id");
      const found = wanted === null ? every : every.filter((launch) => launch.id === wanted);
      const offset = Number(url.searchParams.get("offset") ?? 0);
      return Response.json({
        ...body,
        launches: found.slice(offset, offset + limit),
        totals: { ...body.totals, launches: found.length },
        next_offset: offset + limit < found.length ? offset + limit : null,
      });
    };
  }, count);
}

test("Show more runs goes on past the first hundred runs", async ({ page }) => {
  await withResearcherRole(page);
  await withManyRuns(page, 130);
  await page.goto("/ai-runs");
  const rows = page.getByTestId("ai-run-row");
  await expect(rows).toHaveCount(25, { timeout: 20_000 });
  for (const shown of [50, 75, 100, 125, 130]) {
    await page.getByRole("button", { name: "Show more runs" }).click();
    await expect(rows).toHaveCount(shown);
  }
  await expect(page.getByRole("button", { name: "Show more runs" })).toHaveCount(0);
  await expect(page.getByText("AI runs could not load")).toHaveCount(0);
});

test("a copied link opens a run that is not on the first page", async ({ page }) => {
  await withResearcherRole(page);
  await withManyRuns(page, 130);
  await page.goto(`/ai-runs?run=${oldRun}`);
  await expect(page.getByTestId("ai-run-drawer")).toContainText("Run number 129", {
    timeout: 20_000,
  });
});

test("a link that cannot be read says why", async ({ page }) => {
  await page.addInitScript(() => {
    const real = window.fetch.bind(window);
    window.fetch = async (input, init) => {
      const url = input instanceof Request ? input.url : String(input);
      if (!url.includes("address=")) return real(input, init);
      return Response.json(
        {
          type: "about:blank",
          title: "This link cannot be read",
          status: 400,
          code: "link-refused",
          detail: "The server at this address did not answer.",
        },
        { status: 400, headers: { "content-type": "application/problem+json" } },
      );
    };
  });
  await page.goto(`/projects/${p07}/upload`);
  await page.getByRole("radio", { name: "From a link or storage" }).click({ timeout: 20_000 });
  const panel = page.getByTestId("link-import");
  await panel.getByLabel("Address").fill("https://data.example.org/scans/");
  await panel.getByRole("button", { name: "Check" }).click();
  await expect(panel).toContainText("The server at this address did not answer.");
});

test("What files work opens over the upload and offers only what works", async ({ page }) => {
  await page.goto(`/projects/${p07}/upload`);
  await page.getByRole("button", { name: "What files work?" }).first().click({ timeout: 20_000 });
  const drawer = page.getByTestId("formats-drawer");
  await expect(drawer).toContainText("CSV or TSV");
  await expect(drawer).toContainText("bad-pattern");
  await expect(drawer.getByRole("button", { name: "CSV" })).toHaveCount(0);
  await expect(drawer).not.toContainText("Check a file");
  await expect(page).not.toHaveURL(/formats=/);
});
