import type { BrowserContext } from "@playwright/test";
import { expect, test } from "./harness.ts";
import { bounds, decideAll, joined, projectWithSlide, submit, unzip } from "./path-steps.ts";
import { areaOf, box, polygon, type Ring, regionReview } from "./region-steps.ts";
import { adjudicatorUsername, call, sql } from "./support.ts";

test.skip(adjudicatorUsername === "", "The local stack has no second test user");
test.use({ viewport: { width: 1440, height: 900 } });

interface Layer {
  features: { geometry: { coordinates: Ring[] }; properties: { name: string } }[];
}

const wide = box(60, 60, 360, 260);
const narrow = box(60, 60, 160, 260);
const halves = [box(400, 60, 500, 260), box(500, 60, 600, 260)];
const REGIONS = [box(60, 60, 260, 260), box(400, 60, 600, 260), box(60, 420, 260, 620)];

test("two reviewers differ, the queue settles each region, and every file holds the settled outlines and numbers", async ({
  page,
  browser,
  researcher,
}) => {
  test.setTimeout(300_000);
  const contexts: BrowserContext[] = [];
  try {
    const { projectId, slideId } = await projectWithSlide(page, "Settle path");
    const colleague = await joined(browser, researcher, projectId, adjudicatorUsername);
    contexts.push(colleague.context);
    const reviewers = [researcher.me, colleague.me];
    const taskId = await regionReview(page, projectId, slideId, reviewers, REGIONS);
    const task = `/api/review-tasks/${taskId}`;
    const slide = `${task}/slides/${slideId}`;
    const sent = async (who: typeof page, method: string, path: string, body: unknown) => {
      const reply = await call(who, method, `${slide}${path}`, body);
      expect([200, 201], JSON.stringify(reply.json)).toContain(reply.status);
    };
    await sent(page, "PUT", "/edits/T1", { geometry: polygon(wide) });
    await sent(colleague.page, "PUT", "/edits/T1", { geometry: polygon(narrow) });
    await sent(colleague.page, "POST", "/edits/T2/split", {
      parts: halves.map((ring) => ({ geometry: polygon(ring) })),
    });
    await decideAll(page, slide, ["T1", "T2", "T3"]);
    await decideAll(colleague.page, slide, ["T1", "T2"]);
    await sent(colleague.page, "PUT", "/decisions/T3", { answer: "1", reasons: ["artefact"] });
    await submit(page, slide);
    await submit(colleague.page, slide);

    await page.goto(`/tasks/${taskId}/disagreements`);
    const settle = page.getByTestId("outline-settle");
    const settled = () =>
      sql(
        `SELECT string_agg(kind || number || ' ' || value, ',' ORDER BY number) FROM disagreement_decisions WHERE task_id = '${taskId}'`,
      );
    const agreeOn = async (object: string) => {
      await page
        .getByRole("group", { name: `Your decision on ${object}` })
        .getByRole("button", { name: /^Certainly(?! not)/ })
        .click();
      await expect.poll(settled).toContain(`region${object.slice(1)} agree`);
    };
    await page.getByRole("button", { name: /^T1 / }).click();
    await settle
      .locator("span", { hasText: "E2E Adjudicator" })
      .getByRole("button", { name: "Use this outline" })
      .click();
    await expect(settle).toHaveAttribute("data-settled", "picked");
    await agreeOn("T1");
    await page.getByRole("button", { name: /^T2 / }).click();
    await settle.getByRole("button", { name: "Use this outline" }).click();
    await expect(settle).toHaveAttribute("data-settled", "picked");
    await agreeOn("T2");
    await page.getByRole("button", { name: /^T3 / }).click();
    await agreeOn("T3");
    const evaluation = await call(page, "GET", `${task}/evaluation`);
    const [aiArea, settledArea, shared] = [120_000, 100_000, 100_000];
    expect(evaluation.json).toMatchObject({
      overall_dice: { value: expect.closeTo((2 * shared) / (aiArea + settledArea), 6) },
    });

    await page.goto(`/tasks/${taskId}/sign-off`);
    const modal = page.getByRole("dialog", { name: /^Sign off / });
    await modal.getByRole("button", { name: /^Sign with/ }).click();
    await expect(modal.getByText(/Evaluation v1 · signed/)).toBeVisible();
    const csv = await page.request.get(`${task}/evaluation/exports/objects.csv`);
    const lines = (await csv.text()).trim().split(/\r?\n/);
    const columns = (lines[0] ?? "").split(",");
    const shown = ["number", "agree", "disagree", "unsure", "consensus", "queue_decision"];
    const numbers = lines.slice(1).map((line) => {
      const cells = line.split(",");
      return shown.map((name) => cells[columns.indexOf(name)]).join(" ");
    });
    expect(numbers.sort()).toEqual([
      "1 2 0 0 agree agree",
      "2 2 0 0 agree agree",
      "3 1 1 0 agree agree",
    ]);
    await page.goto(`/tasks/${taskId}/dataset`);
    await page.getByTestId("dataset-note").fill("Settled outlines");
    await page.getByTestId("dataset-freeze").click();
    await expect(page.getByTestId("dataset-version-1")).toBeVisible({ timeout: 30_000 });
    const download = page.waitForEvent("download");
    await page.getByTestId("dataset-version-1-download").click();
    const zip = await (await download).path();
    const [name = ""] = unzip(zip, "-Z1")
      .split("\n")
      .filter((entry) => entry.endsWith(".geojson"));
    const { features } = JSON.parse(unzip(zip, "-p", name)) as Layer;
    const held = Object.fromEntries(
      features.map(({ geometry, properties }) => {
        const ring = geometry.coordinates[0] ?? [];
        return [properties.name, { bounds: bounds(ring), area: areaOf(ring) }];
      }),
    );
    expect(held).toEqual({
      T1: { bounds: [60, 60, 160, 260], area: 20_000 },
      T2a: { bounds: [400, 60, 500, 260], area: 20_000 },
      T2b: { bounds: [500, 60, 600, 260], area: 20_000 },
      T3: { bounds: [60, 420, 260, 620], area: 40_000 },
    });
  } finally {
    for (const context of contexts) await context.close();
  }
});
