import type { Page } from "@playwright/test";
import { expect, test } from "./harness.ts";
import { bounds, guided, projectWithSlide } from "./path-steps.ts";
import {
  box,
  cornerOf,
  drag,
  editOutline,
  openRegion,
  type Point,
  regionReview,
  restedPoints,
} from "./region-steps.ts";
import { call } from "./support.ts";

test.use({ viewport: { width: 1440, height: 900 } });

type Edit = { object: string; geometry: { coordinates: number[][][] } | null };

test("two tabs of one reviewer never overwrite each other's outline without asking", async ({
  page,
  context,
  researcher,
}) => {
  test.setTimeout(300_000);
  const { projectId, slideId } = await projectWithSlide(page, "Two tabs");
  const taskId = await regionReview(
    page,
    projectId,
    slideId,
    [researcher.me],
    [box(60, 60, 260, 260), box(400, 60, 600, 260)],
  );
  const path = `/projects/${projectId}/slides/${slideId}?task=${taskId}&mode=guided`;
  const savedBox = async (object: string) => {
    const reply = await call(page, "GET", `/api/review-tasks/${taskId}/slides/${slideId}/layer`);
    expect(reply.status, JSON.stringify(reply.json)).toBe(200);
    const edits = Reflect.get(reply.json ?? {}, "edits") as Edit[];
    const ring = edits.find((edit) => edit.object === object)?.geometry?.coordinates[0];
    return ring === undefined ? null : bounds(ring);
  };
  const pullCorner = async (tab: Page, points: Point[], by: number) => {
    const corner = cornerOf(points);
    await drag(tab, corner, { x: corner.x + by, y: corner.y + by });
    await guided(tab).getByTestId("shape-edit-bar").getByRole("button", { name: "Done" }).click();
    await expect(tab.getByTestId("outline-editor")).toHaveCount(0);
  };
  const pull = async (tab: Page, object: string, by: number) => {
    await tab.bringToFront();
    await pullCorner(tab, await editOutline(tab, object), by);
  };
  const right = async (object: string) => (await savedBox(object))?.[2] ?? 0;
  const banner = (tab: Page) => tab.getByTestId("conflict-notice");

  const other = await context.newPage();
  for (const [object, choice] of [
    ["T1", "Keep mine"],
    ["T2", "Keep theirs"],
  ] as const) {
    await openRegion(page, path, object);
    await openRegion(other, path, object);
    await pull(page, object, 60);
    await expect.poll(() => savedBox(object)).not.toBeNull();
    const first = await savedBox(object);

    await pull(other, object, 20);
    await expect(banner(other)).toContainText(`You changed ${object} in another tab and here`);
    expect(await savedBox(object)).toEqual(first);

    await other.getByRole("button", { name: choice }).click();
    await expect(banner(other)).toHaveCount(0);
    if (choice === "Keep mine") {
      await expect.poll(() => right(object)).toBeLessThan(first?.[2] ?? 0);
    } else {
      expect(await savedBox(object)).toEqual(first);
      const edit = guided(other).getByRole("button", {
        name: /^(Edit shape|Adjust the outline)\b/,
      });
      await edit.first().click();
      await pullCorner(other, await restedPoints(other, object), 20);
      await expect.poll(() => right(object)).toBeGreaterThan(first?.[2] ?? 0);
      await expect(banner(other)).toHaveCount(0);
    }
  }
});
