import type { BrowserContext } from "@playwright/test";
import { draw, openLayer, shapes, stageOf, storedShapes, verticesOf } from "./draw-steps.ts";
import { expect, test } from "./harness.ts";
import { annotateTask, joined, projectWithSlide } from "./path-steps.ts";
import { adjudicatorUsername, sql } from "./support.ts";

test.skip(adjudicatorUsername === "", "The local stack has no second test user");
test.use({ viewport: { width: 1440, height: 900 } });

const first = [
  [200, 150],
  [420, 170],
  [380, 360],
  [220, 330],
] as const;
const second = [
  [500, 200],
  [640, 210],
  [600, 340],
] as const;

test("two experts draw on one shared layer, undo and redo, reload, and both see what the server holds", async ({
  page,
  browser,
  researcher,
}) => {
  test.setTimeout(300_000);
  const contexts: BrowserContext[] = [];
  try {
    const { projectId, slideId } = await projectWithSlide(page, "Annotate path");
    const colleague = await joined(browser, researcher, projectId, adjudicatorUsername);
    contexts.push(colleague.context);
    const taskId = await annotateTask(page, projectId, slideId, [researcher.me, colleague.me]);
    const path = `/projects/${projectId}/slides/${slideId}?task=${taskId}&tab=objects`;
    const live = () => storedShapes(taskId);

    await openLayer(page, path);
    await draw(page, first);
    await expect(shapes(page)).toHaveCount(1);
    await draw(page, second);
    await expect(shapes(page)).toHaveCount(2);
    const both = await verticesOf(page);
    await expect.poll(live).toEqual(both);

    await page.keyboard.press("Control+z");
    await expect(shapes(page)).toHaveCount(1);
    await expect.poll(() => live().length).toBe(1);
    await page.keyboard.press("Control+Shift+z");
    await expect(shapes(page)).toHaveCount(2);
    await expect.poll(live).toEqual(both);
    await page.keyboard.press("Control+z");
    await expect.poll(() => live().length).toBe(1);
    await expect(stageOf(page)).toHaveAttribute("data-save-state", "saved");

    await openLayer(page, path);
    await expect(shapes(page)).toHaveCount(1);
    const kept = await verticesOf(page);
    expect(live()).toEqual(kept);

    await openLayer(colleague.page, path);
    await expect(shapes(colleague.page)).toHaveCount(1);
    expect(await verticesOf(colleague.page)).toEqual(kept);
    await draw(colleague.page, second);
    await expect(shapes(colleague.page)).toHaveCount(2);
    const together = await verticesOf(colleague.page);
    await expect.poll(live).toEqual(together);

    await openLayer(page, path);
    await expect(shapes(page)).toHaveCount(2);
    expect(await verticesOf(page)).toEqual(together);
    const authors = sql(
      `SELECT created_by_user_id FROM annotations WHERE task_id = '${taskId}' AND deleted_at IS NULL`,
    ).split("\n");
    expect(authors.sort()).toEqual([researcher.me, colleague.me].sort());
  } finally {
    for (const context of contexts) await context.close();
  }
});
