import type { AiLaunch, AiRunSlide, AiRunsPage } from "@parfocal/api-client";
import type { Locator, Page } from "@playwright/test";
import { expect, test } from "./a11y.ts";
import { withResearcherRole } from "./persona.ts";

type Change = "own-slides" | "missing-values";

const openRuns = async (page: Page, change: Change = "own-slides") => {
  await page.addInitScript((wanted) => {
    const real = window.fetch.bind(window);
    window.fetch = async (input, init) => {
      const response = await real(input, init);
      const url = new URL(input instanceof Request ? input.url : String(input), location.href);
      if (!url.pathname.endsWith("/api/ai-runs")) return response;
      const body = (await response.json()) as AiRunsPage;
      body.launches = body.launches.map((launch, at) => ({
        ...launch,
        slides: launch.slides.map((slide, index) => ({
          ...slide,
          slide_id: `00000000-0000-4000-9000-${String(at * 100 + index).padStart(12, "0")}`,
          name: slide.blinded ? null : `R${at + 1}-S${index + 1}.svs`,
        })),
      }));
      const [first] = body.launches;
      if (wanted === "missing-values" && first) {
        Object.assign(first, {
          status: "done",
          gpu_seconds: 0,
          cost_dollars: null,
          cells: 0,
          regions: 0,
          started_by_name: null,
          result_set_ids: [],
          slides: first.slides.map((slide, index) => ({
            ...slide,
            status: "done",
            actions: [],
            cells: index === 0 ? 0 : null,
            regions: null,
            gpu_seconds: 0,
            cost_dollars: null,
          })),
        });
      }
      Object.assign(window, { shownRuns: body });
      return Response.json(body);
    };
  }, change);
  await page.goto("/ai-runs");
  await expect(page.getByTestId("ai-run-row")).toHaveCount(7, { timeout: 20_000 });
  return page.evaluate(() => (window as unknown as { shownRuns: AiRunsPage }).shownRuns.launches);
};

const count = (value: number) => value.toLocaleString("en-GB");

const found = (cells: number | null, regions: number | null) => {
  if (cells) return `${count(cells)} cells`;
  if (regions) return `${count(regions)} regions`;
  return "";
};

const minutes = (seconds: number) => {
  const all = Math.max(1, Math.round(seconds / 60));
  const hours = Math.floor(all / 60);
  if (hours === 0) return `${all} min`;
  return all % 60 === 0 ? `${hours} h` : `${hours} h ${all % 60} min`;
};

const statusOf = (launch: AiLaunch) => {
  const total = launch.slides.length;
  if (launch.status === "running" || launch.status === "queued")
    return `Running, ${launch.done} of ${total}`;
  if (launch.status === "failed")
    return total === 1 ? "Failed" : `${launch.failed} of ${total} failed`;
  return { done: "Done", imported: "Imported", paused: "Paused", cancelled: "Canceled" }[
    launch.status
  ];
};

const nameOf = (slide: AiRunSlide, total: number) =>
  slide.name ?? `Slide ${slide.position} of ${total}`;

async function expectOwnSlide(row: Locator, launch: AiLaunch, slide: AiRunSlide) {
  const link = row.getByRole("link", { name: nameOf(slide, launch.slides.length), exact: true });
  await expect(link).toHaveAttribute("href", new RegExp(`/slides/${slide.slide_id}`));
  if (slide.blinded) {
    await expect(row.locator("img")).toHaveCount(0);
  } else {
    await expect(row.locator("img")).toHaveAttribute(
      "src",
      `/api/slides/${slide.slide_id}/thumbnail`,
    );
  }
}

const rowOf = (page: Page, launch: AiLaunch) =>
  page.locator(`[data-testid="ai-run-row"][data-launch="${launch.id}"]`);

const openDrawer = async (page: Page, launch: AiLaunch) => {
  await rowOf(page, launch).locator("button[data-phi]").click();
  const drawer = page.getByTestId("ai-run-drawer");
  await expect(drawer).toBeVisible();
  return drawer;
};

const costColumn = async (page: Page) => {
  await page.getByRole("button", { name: "View", exact: true }).click();
  await page.getByRole("menuitemcheckbox", { name: /Cost/ }).click();
  await page.keyboard.press("Escape");
};

test("every row shows the status, count, compute, cost and slides of its own run", async ({
  page,
}) => {
  const launches = await openRuns(page);
  await costColumn(page);
  for (const launch of launches) {
    const row = rowOf(page, launch);
    await expect(row).toContainText(statusOf(launch));
    await expect(row).toContainText(launch.project_name);
    const total = found(launch.cells, launch.regions);
    if (total) await expect(row).toContainText(total);
    if (launch.source === "parfocal") {
      await expect(row).toContainText(minutes(launch.gpu_seconds));
      if (launch.cost_dollars !== null)
        await expect(row).toContainText(`$${launch.cost_dollars.toFixed(2)}`);
    }
    const [only] = launch.slides;
    if (launch.slides.length === 1 && only) {
      await expectOwnSlide(row, launch, only);
      continue;
    }
    await row.getByRole("button", { name: `Show ${launch.slides.length} slides` }).click();
    const more = page.getByTestId("ai-run-end").getByRole("button", { name: /^Show .* more/ });
    if (await more.count()) await more.click();
    const slides = page.getByTestId("ai-run-slide");
    await expect(slides).toHaveCount(launch.slides.length);
    for (const [index, slide] of launch.slides.entries()) {
      const line = slides.nth(index);
      await expectOwnSlide(line, launch, slide);
      const own = found(slide.cells, slide.regions);
      if (own) await expect(line).toContainText(own);
      if (launch.source === "parfocal" && slide.gpu_seconds > 0)
        await expect(line).toContainText(minutes(slide.gpu_seconds));
    }
    await row.getByRole("button", { name: `Hide ${launch.slides.length} slides` }).click();
  }
});

test("each drawer shows its own run and keeps nothing from the one opened before", async ({
  page,
}) => {
  const launches = await openRuns(page);
  for (const launch of launches) {
    const drawer = await openDrawer(page, launch);
    await expect(drawer).toContainText(statusOf(launch));
    await expect(drawer).toContainText(launch.project_name);
    const figures = drawer.getByTestId("ai-run-figures");
    const total = found(launch.cells, launch.regions);
    if (total) await expect(figures).toContainText(total.split(" ")[0] ?? "");
    if (launch.source === "parfocal") {
      await expect(figures).toContainText(minutes(launch.gpu_seconds));
      if (launch.cost_dollars !== null) {
        await expect(figures).not.toContainText("$");
        await figures.getByRole("button", { name: "Show", exact: true }).click();
        await expect(figures).toContainText(`$${launch.cost_dollars.toFixed(2)}`);
      }
    }
    for (const item of launch.classes)
      await expect(drawer).toContainText(`${item.name}${count(item.count)}`);
    const slides = drawer.getByTestId("ai-run-drawer-slide");
    for (const more of await drawer.getByRole("button", { name: /^Show .* more slide/ }).all())
      await more.click();
    await expect(slides).toHaveCount(launch.slides.length);
    const ordered = [
      ...launch.slides.filter((slide) => slide.status === "failed"),
      ...launch.slides.filter((slide) => slide.status !== "failed"),
    ];
    for (const [index, slide] of ordered.entries()) {
      const line = slides.nth(index);
      await expectOwnSlide(line, launch, slide);
      const own = found(slide.cells, slide.regions);
      if (own) await expect(line).toContainText(own);
    }
    await expect(drawer.getByText(launch.id)).toBeHidden();
    await drawer.getByRole("button", { name: /^Details/ }).click();
    await expect(drawer.getByText(launch.id)).toBeVisible();
    await drawer.getByRole("button", { name: "Close" }).click();
    await expect(drawer).toBeHidden();
  }
});

test("a missing value reads as missing and a real zero as zero", async ({ page }) => {
  const [launch] = await openRuns(page, "missing-values");
  if (!launch) throw new Error("no run to check");
  await costColumn(page);
  const row = rowOf(page, launch);
  await expect(row.getByText("Not recorded")).toHaveCount(3);
  await expect(row).not.toContainText("0 min");
  await expect(row).not.toContainText("$0");
  await row.getByRole("button", { name: `Show ${launch.slides.length} slides` }).click();
  const slides = page.getByTestId("ai-run-slide");
  await expect(slides.nth(0)).toContainText("0 cells");
  await expect(slides.nth(1)).not.toContainText("cells");
  await expect(slides.nth(1)).not.toContainText("min");
  const drawer = await openDrawer(page, launch);
  const figures = drawer.getByTestId("ai-run-figures");
  await expect(figures).toContainText("Cells0");
  await expect(figures).not.toContainText("Compute");
  await expect(figures).not.toContainText("Cost");
});

test("a thumbnail that fails leaves a marked placeholder in its place", async ({ page }) => {
  const launches = await openRuns(page);
  const launch = launches.find((item) => item.slides.length === 1);
  if (!launch) throw new Error("no run of one slide");
  const row = rowOf(page, launch);
  await row.locator("img").dispatchEvent("error");
  await expect(row.locator("img")).toHaveCount(0);
  await expect(row.getByTestId("slide-thumb-fallback")).toHaveText("SVS");
});

test("with grouping off each row carries its own slide's status and count", async ({ page }) => {
  const launches = await openRuns(page);
  const mixed = launches.find((item) => item.failed > 0 && item.slides.length > 1);
  if (!mixed) throw new Error("no run with a failed slide");
  await page.getByRole("button", { name: "View", exact: true }).click();
  await page.getByRole("menuitemcheckbox", { name: "Group slides by launch" }).click();
  await page.keyboard.press("Escape");
  const rows = page.locator(`[data-testid="ai-run-row"][data-launch="${mixed.id}"]`);
  await expect(rows).toHaveCount(mixed.slides.length);
  for (const [index, slide] of mixed.slides.entries()) {
    const row = rows.nth(index);
    await expect(row).toContainText(slide.status === "failed" ? "Failed" : "Done");
    const own = found(slide.cells, slide.regions);
    if (own) await expect(row).toContainText(own);
    await expect(row).not.toContainText(found(mixed.cells, mixed.regions));
  }
});

test("moving straight from one run to another carries no data or open part across", async ({
  page,
}) => {
  const launches = await openRuns(page);
  const [first, second] = launches.filter((launch) => launch.source === "parfocal");
  if (!first || !second) throw new Error("no two runs to compare");
  const drawer = await openDrawer(page, first);
  await drawer.getByRole("button", { name: "Show", exact: true }).click();
  await drawer.getByRole("button", { name: /^Details/ }).click();
  await expect(drawer.getByText(first.id)).toBeVisible();
  await page.evaluate((run) => {
    window.history.pushState({}, "", `/ai-runs?run=${run}`);
    window.dispatchEvent(new PopStateEvent("popstate"));
  }, second.id);
  await expect(drawer.getByRole("heading", { level: 2 })).toContainText(second.model_title);
  await expect(drawer.getByText(first.id)).toHaveCount(0);
  await expect(drawer.getByText(second.id)).toBeHidden();
  await expect(drawer.getByRole("button", { name: "Show", exact: true })).toBeVisible();
  for (const slide of first.slides) {
    if (slide.name) await expect(drawer.getByText(slide.name, { exact: true })).toHaveCount(0);
    await expect(drawer.locator(`img[src*="${slide.slide_id}"]`)).toHaveCount(0);
  }
});

test("a run linked while the list still loads shows nothing until its own data is there", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const real = window.fetch.bind(window);
    const gate = new Promise<void>((open) => Object.assign(window, { openGate: open }));
    window.fetch = async (input, init) => {
      const url = input instanceof Request ? input.url : String(input);
      if (new URL(url, location.href).pathname.endsWith("/api/ai-runs")) await gate;
      return real(input, init);
    };
  });
  await page.goto("/ai-runs?run=00000000-0000-4000-8000-0000000a1003");
  await expect(page.getByRole("heading", { name: "AI runs" })).toBeVisible({ timeout: 20_000 });
  await expect(page.getByTestId("ai-run-drawer")).toHaveCount(0);
  await expect(page.getByTestId("slide-thumb")).toHaveCount(0);
  await page.evaluate(() => (window as unknown as { openGate: () => void }).openGate());
  await expect(page.getByTestId("ai-run-drawer")).toContainText("Kather colorectal tissue types");
});

for (const [width, scheme] of [
  [1440, "light"],
  [1440, "dark"],
  [820, "light"],
  [820, "dark"],
] as const) {
  test(`no drawer cuts its title or keeps an empty strip at ${width} px in ${scheme}`, async ({
    page,
  }) => {
    await withResearcherRole(page);
    await page.setViewportSize({ width, height: 1100 });
    await page.emulateMedia({ colorScheme: scheme });
    await page.addInitScript(() => {
      const real = window.fetch.bind(window);
      window.fetch = async (input, init) => {
        const response = await real(input, init);
        const url = new URL(input instanceof Request ? input.url : String(input), location.href);
        if (!url.pathname.endsWith("/api/ai-runs")) return response;
        const body = (await response.json()) as AiRunsPage;
        body.launches = body.launches.map((launch) => ({
          ...launch,
          model_title: "Nuclei segmentation and classification for H&E lymph node metastasis",
          project_name: "Multicentre validation of sentinel lymph node metastasis detection 2026",
          slides: launch.kind === "tumor-map" ? [] : launch.slides,
        }));
        Object.assign(window, { shownRuns: body });
        return Response.json(body);
      };
    });
    await page.goto("/ai-runs");
    await expect(page.getByTestId("ai-run-row")).toHaveCount(7, { timeout: 20_000 });
    const launches = await page.evaluate(
      () => (window as unknown as { shownRuns: AiRunsPage }).shownRuns.launches,
    );
    for (const launch of launches) {
      const drawer = await openDrawer(page, launch);
      const cut = await drawer
        .locator("h2, h2 ~ p, dd")
        .evaluateAll((nodes) =>
          nodes.filter((node) => node.scrollWidth > node.clientWidth + 1).map((n) => n.textContent),
        );
      expect(cut).toEqual([]);
      const body = drawer.locator('[data-slot="drawer-body"]');
      expect(await body.evaluate((node) => node.scrollWidth - node.clientWidth)).toBeLessThan(2);
      const empty = await drawer
        .locator('[data-slot="zone"], [data-slot="drawer-panel"] > div')
        .evaluateAll((nodes) => nodes.filter((node) => !node.textContent?.trim()).length);
      expect(empty).toBe(0);
      const hasFooter =
        launch.kind === "model-run" &&
        launch.source !== "imported" &&
        launch.project_id === "00000000-0000-4000-8003-000000000003";
      await expect(drawer.getByRole("button", { name: "Run again" })).toHaveCount(
        hasFooter ? 1 : 0,
      );
      await expect(drawer.getByRole("progressbar")).toHaveCount(
        launch.status === "running" ? 1 : 0,
      );
      await drawer.getByRole("button", { name: "Close" }).click();
      await expect(drawer).toBeHidden();
    }
  });
}

test("the classes add up to the cells and no slide is listed twice", async ({ page }) => {
  await page.goto("/ai-runs");
  await page.getByTestId("ai-run-row").first().waitFor({ timeout: 20_000 });
  await page.getByRole("button", { name: "Colon cell typer", exact: true }).click();
  const drawer = page.getByTestId("ai-run-drawer");
  await expect(drawer.getByTestId("ai-run-figures")).toContainText("94,851");
  for (const line of ["Tumor40,212", "Stroma29,106", "Lymphocyte17,894", "Other7,639"])
    await expect(drawer).toContainText(line);
  const sources = await drawer
    .getByTestId("ai-run-drawer-slide")
    .locator("a")
    .evaluateAll((links) => links.map((link) => link.getAttribute("href")));
  expect(new Set(sources).size).toBe(sources.length);
  await expect(drawer).toContainText("out of GPU memory");
});
