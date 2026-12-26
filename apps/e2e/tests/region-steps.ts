import type { Page } from "@playwright/test";
import { expect } from "./harness.ts";
import { guided, uploadResult } from "./path-steps.ts";
import { call, idOf } from "./support.ts";

export type Point = { x: number; y: number };
export type Ring = number[][];

export function box(left: number, top: number, right: number, bottom: number): Ring {
  return [
    [left, top],
    [right, top],
    [right, bottom],
    [left, bottom],
    [left, top],
  ];
}

export const polygon = (ring: Ring) => ({ type: "Polygon", coordinates: [ring] });

export function areaOf(ring: Ring): number {
  const sum = ring.reduce((total, [x = 0, y = 0], index) => {
    const [nextX = 0, nextY = 0] = ring[(index + 1) % ring.length] ?? [];
    return total + x * nextY - nextX * y;
  }, 0);
  return Math.abs(sum) / 2;
}

export async function regionReview(
  page: Page,
  projectId: string,
  slideId: string,
  reviewers: string[],
  regions: Ring[],
  more: Record<string, unknown> = {},
): Promise<string> {
  const content = JSON.stringify({
    format: "parfocal-results",
    version: 1,
    objects: regions.map((ring) => ({
      kind: "region",
      geometry: polygon(ring),
      class: "Tumor",
      score: 0.8,
    })),
  });
  const setId = await uploadResult(
    page,
    projectId,
    slideId,
    "regions.parfocal.json",
    Buffer.from(content),
  );
  const made = await call(page, "POST", `/api/projects/${projectId}/review-tasks`, {
    name: "Review the regions",
    kind: "review",
    slide_ids: [slideId],
    result_sets: [{ slide_id: slideId, result_set_id: setId }],
    reviewer_ids: reviewers,
    split: "everyone",
    scope: { kind: "all-regions" },
    blinded: false,
    ...more,
  });
  expect(made.status, JSON.stringify(made.json)).toBe(201);
  return idOf(made);
}

export async function openRegion(page: Page, path: string, object: string): Promise<void> {
  await page.goto(`${path}&object=${object}`);
  await expect(guided(page)).toHaveAttribute("data-ready", "true", { timeout: 60_000 });
  await expect(guided(page)).toHaveAttribute("data-current", object);
}

async function handlesNow(page: Page): Promise<Point[]> {
  await expect(page.getByTestId("outline-point").first()).toBeVisible();
  return page.getByTestId("outline-point").evaluateAll((nodes) =>
    nodes.map((node) => {
      const { x, y, width, height } = (
        node as unknown as {
          getBoundingClientRect(): { x: number; y: number; width: number; height: number };
        }
      ).getBoundingClientRect();
      return { x: x + width / 2, y: y + height / 2 };
    }),
  );
}

export async function editOutline(page: Page, object: string): Promise<Point[]> {
  await page.keyboard.press("Enter");
  return restedPoints(page, object);
}

export async function restedPoints(page: Page, object: string): Promise<Point[]> {
  await expect(page.getByTestId("outline-editor")).toHaveAttribute("data-editing", object);
  let last = "";
  await expect
    .poll(
      async () => {
        const next = JSON.stringify(await handlesNow(page));
        const rested = next === last;
        last = next;
        return rested;
      },
      { intervals: [250] },
    )
    .toBe(true);
  return JSON.parse(last) as Point[];
}

export async function drag(page: Page, from: Point, to: Point): Promise<void> {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 12 });
  await page.mouse.up();
}

export const cornerOf = (points: Point[]) =>
  points.reduce((best, point) => (point.x + point.y > best.x + best.y ? point : best));
