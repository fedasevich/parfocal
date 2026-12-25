import type { Page } from "@playwright/test";
import { expect, test } from "./harness.ts";
import { answerWith, bounds, guided, projectWithSlide } from "./path-steps.ts";
import { box, cornerOf, drag, editOutline, openRegion, regionReview } from "./region-steps.ts";
import { call, sql } from "./support.ts";

test.use({ viewport: { width: 1440, height: 900 } });

interface Exported {
  features: { id: string; geometry: { coordinates: number[][][] } }[];
}

const REGIONS = [
  box(60, 60, 260, 260),
  box(400, 60, 600, 260),
  box(60, 420, 260, 620),
  box(250, 420, 450, 620),
];

async function submit(page: Page): Promise<void> {
  await page.getByTestId("submit-dialog").getByTestId("dialog-submit").click();
  await expect(page.getByRole("dialog", { name: "Slide 1 submitted" })).toBeVisible();
}

test("a reviewer redraws, splits and merges regions, submits, reopens, changes them and submits again", async ({
  page,
  researcher,
}) => {
  test.setTimeout(300_000);
  const { projectId, slideId } = await projectWithSlide(page, "Reopen path");
  const taskId = await regionReview(page, projectId, slideId, [researcher.me], REGIONS);
  const path = `/projects/${projectId}/slides/${slideId}?task=${taskId}&mode=guided`;
  const bar = guided(page).getByTestId("shape-edit-bar");
  const exported = async () => {
    const reply = await call(page, "GET", `/api/review-tasks/${taskId}/slides/${slideId}/export`);
    expect(reply.status, JSON.stringify(reply.json)).toBe(200);
    return Object.fromEntries(
      (reply.json as Exported).features.map(({ id, geometry }) => [
        id,
        bounds(geometry.coordinates[0] ?? []),
      ]),
    );
  };
  const submittedAt = () =>
    sql(
      `SELECT coalesce(submitted_at::text, 'open') FROM review_assignments WHERE task_id = '${taskId}'`,
    );
  const pullCorner = async (from: number): Promise<number> => {
    await openRegion(page, path, "T1");
    const points = await editOutline(page, "T1");
    const corner = cornerOf(points);
    const width = corner.x - Math.min(...points.map(({ x }) => x));
    await drag(page, corner, { x: corner.x + 30, y: corner.y + 30 });
    await bar.getByRole("button", { name: "Done" }).click();
    await expect(page.getByTestId("outline-editor")).toHaveCount(0);
    return Math.round(from + (30 * (from - 60)) / width);
  };
  const near = (side: number, value: number | undefined) =>
    expect(Math.abs((value ?? 0) - side)).toBeLessThanOrEqual(1);

  const firstSide = await pullCorner(260);
  await expect.poll(async () => (await exported())["T1"]?.[2]).toBeGreaterThan(260);
  near(firstSide, (await exported())["T1"]?.[2]);

  await openRegion(page, path, "T2");
  const points = await editOutline(page, "T2");
  const xs = points.map(({ x }) => x);
  const ys = points.map(({ y }) => y);
  const middle = (Math.min(...xs) + Math.max(...xs)) / 2;
  await bar.getByRole("button", { name: "Split", exact: true }).click();
  await expect(bar).toHaveAttribute("data-tool", "cut");
  await drag(page, { x: middle, y: Math.min(...ys) - 30 }, { x: middle, y: Math.max(...ys) + 30 });
  const fate = guided(page).getByTestId("shape-fate-bar");
  await expect(fate).toContainText("T2 is split into T2a, T2b.");

  await openRegion(page, path, "T3");
  await editOutline(page, "T3");
  await bar.getByRole("button", { name: "Merge", exact: true }).click();
  await expect(bar).toHaveAttribute("data-tool", "merge");
  const other = page.locator('[data-testid="ai-object"][data-object="T4"]');
  const frame = (await other.boundingBox()) ?? { x: 0, y: 0, width: 0, height: 0 };
  await page.mouse.click(frame.x + frame.width / 2, frame.y + frame.height / 2);
  await bar.getByRole("button", { name: "Merge 2 regions" }).click();
  await expect(guided(page)).toContainText("Merged with T4");

  await openRegion(page, path, "T1");
  for (const region of ["T1", "T2", "T3"]) expect(await answerWith(page, "5")).toBe(region);
  await page.keyboard.press("5");
  await page.getByTestId("guided-ready-card").getByTestId("guided-ready-submit").click();
  await page
    .getByTestId("submit-dialog")
    .getByRole("radiogroup", { name: "Is the AI result acceptable for this slide?" })
    .getByRole("radio", { name: "4" })
    .click();
  await submit(page);
  const firstSubmit = submittedAt();
  expect(firstSubmit).not.toBe("open");
  const before = await exported();
  near(firstSide, before["T1"]?.[2]);
  expect(before["T3"]).toEqual([60, 420, 450, 620]);
  expect(before["T2a"]?.slice(0, 2)).toEqual([400, 60]);
  expect(before["T2b"]?.slice(2)).toEqual([600, 260]);
  expect(Object.keys(before).sort()).toEqual(["T1", "T2a", "T2b", "T3"]);

  await page.goto(path);
  await page
    .getByTestId("submitted-notice")
    .getByRole("button", { name: "Reopen my review" })
    .click();
  await expect.poll(submittedAt).toBe("open");
  const secondSide = await pullCorner(firstSide);
  await openRegion(page, path, "T2");
  await fate.getByRole("button", { name: "Undo the split" }).click();
  await expect(fate).toHaveCount(0);
  await page.getByTestId("top-submit").click();
  await submit(page);
  expect(submittedAt()).not.toBe("open");
  expect(submittedAt()).not.toBe(firstSubmit);
  const after = await exported();
  near(secondSide, after["T1"]?.[2]);
  expect(after).toEqual({
    T1: after["T1"],
    T2: [400, 60, 600, 260],
    T3: [60, 420, 450, 620],
  });
  const decided = sql(
    `SELECT string_agg(kind || number || ' ' || value, ',' ORDER BY number) FROM review_decisions WHERE task_id = '${taskId}'`,
  );
  expect(decided).toBe("region1 agree,region2 agree,region3 agree,region4 agree");
});
