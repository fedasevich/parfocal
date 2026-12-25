import type { Page } from "@playwright/test";
import { expect } from "./harness.ts";
import { sql } from "./support.ts";

type Corners = readonly (readonly [number, number])[];
type ShapeNode = { getAttribute(name: string): string | null };

export const shapes = (page: Page) => page.getByTestId("polygon-shape");
export const stageOf = (page: Page) => page.getByTestId("slide-stage");

export async function openLayer(page: Page, path: string): Promise<void> {
  await page.goto(path);
  await expect(stageOf(page)).toHaveAttribute("data-state", "ready", { timeout: 60_000 });
  await expect(stageOf(page)).toHaveAttribute("data-annotations", "loaded");
  await expect(stageOf(page)).toHaveAttribute("data-layer", "shared");
}

export async function draw(page: Page, corners: Corners): Promise<void> {
  const box = (await stageOf(page).boundingBox()) ?? { x: 0, y: 0 };
  const [start = [0, 0]] = corners;
  if ((await stageOf(page).getAttribute("data-tool")) !== "polygon") await page.keyboard.press("p");
  await expect(stageOf(page)).toHaveAttribute("data-tool", "polygon");
  for (const [x, y] of corners) await page.mouse.click(box.x + x, box.y + y);
  await page.mouse.click(box.x + start[0] + 2, box.y + start[1] + 1);
}

export async function verticesOf(page: Page): Promise<string[]> {
  const found = await shapes(page).evaluateAll((nodes) =>
    nodes.map((node) => (node as unknown as ShapeNode).getAttribute("data-vertices") ?? ""),
  );
  return found.sort();
}

export function storedShapes(taskId: string): string[] {
  return sql(
    `SELECT string_agg(round(ST_X(point.geom))::int || ' ' || round(ST_Y(point.geom))::int, ' ' ` +
      `ORDER BY point.path) FROM annotations, ST_DumpPoints(ST_ExteriorRing(geometry)) AS point ` +
      `WHERE task_id = '${taskId}' AND deleted_at IS NULL AND point.path[1] < ST_NPoints(geometry) ` +
      `GROUP BY annotations.id`,
  )
    .split("\n")
    .filter(Boolean)
    .sort();
}
