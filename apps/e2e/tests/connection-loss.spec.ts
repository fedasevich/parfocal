import { draw, openLayer, shapes, stageOf, storedShapes, verticesOf } from "./draw-steps.ts";
import { expect, test } from "./harness.ts";
import { annotateTask, answerWith, cellReview, guided, projectWithSlide } from "./path-steps.ts";
import { sql } from "./support.ts";

test.use({ viewport: { width: 1440, height: 900 } });

const triangleAt = (x: number, y: number) =>
  [
    [x, y],
    [x + 110, y + 10],
    [x + 60, y + 100],
  ] as const;

test("a connection lost in the middle of saving loses nothing and stores nothing twice", async ({
  page,
  researcher,
}) => {
  test.setTimeout(300_000);
  const { projectId, slideId } = await projectWithSlide(page, "Lost connection");
  const taskId = await annotateTask(page, projectId, slideId, [researcher.me]);
  const path = `/projects/${projectId}/slides/${slideId}?task=${taskId}&tab=objects`;
  await openLayer(page, path);
  await draw(page, triangleAt(200, 150));
  await expect.poll(() => storedShapes(taskId)).toHaveLength(1);

  const saves = (url: URL) => url.pathname.includes(`/review-tasks/${taskId}/slides/${slideId}/`);
  let reached = 0;
  await page.route(saves, async (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    const answer = await route.fetch();
    if (answer.status() === 201) reached += 1;
    await page.context().setOffline(true);
    await route.abort("connectionreset");
  });
  await draw(page, triangleAt(380, 150));
  await expect.poll(() => reached).toBe(1);
  await expect(stageOf(page)).toHaveAttribute("data-save-state", "retrying");
  expect(storedShapes(taskId)).toHaveLength(2);
  await draw(page, triangleAt(560, 150));
  await expect(shapes(page)).toHaveCount(3);
  expect(storedShapes(taskId)).toHaveLength(2);

  await page.unroute(saves);
  await page.context().setOffline(false);
  await expect(stageOf(page)).toHaveAttribute("data-save-state", "saved", { timeout: 30_000 });
  const drawn = await verticesOf(page);
  expect(drawn).toHaveLength(3);
  expect(storedShapes(taskId)).toEqual(drawn);
  expect(sql(`SELECT count(*) FROM annotations WHERE task_id = '${taskId}'`)).toBe("3");

  await openLayer(page, path);
  await expect(shapes(page)).toHaveCount(3);
  expect(await verticesOf(page)).toEqual(drawn);
});

test("decisions pressed while the connection is lost are all stored once it is back", async ({
  page,
  researcher,
}) => {
  test.setTimeout(300_000);
  const { projectId, slideId } = await projectWithSlide(page, "Lost connection");
  const taskId = await cellReview(page, projectId, slideId, researcher.me, "Decide offline");
  const stored = () =>
    sql(`SELECT 'C' || number || ' ' || answer FROM review_decisions WHERE task_id = '${taskId}'`)
      .split("\n")
      .filter(Boolean)
      .sort();
  await page.goto(`/projects/${projectId}/slides/${slideId}?task=${taskId}&mode=guided`);
  await expect(guided(page)).toHaveAttribute("data-ready", "true", { timeout: 60_000 });
  await page.getByRole("button", { name: "Got it, start" }).click();

  const decisions = (url: URL) => url.pathname.includes(`/review-tasks/${taskId}/slides/`);
  let reached = 0;
  await page.route(decisions, async (route) => {
    if (route.request().method() !== "PUT") return route.fallback();
    const answer = await route.fetch();
    if (answer.ok()) reached += 1;
    await page.context().setOffline(true);
    await route.abort("connectionreset");
  });
  const first = await answerWith(page, "5");
  await expect.poll(() => reached).toBe(1);
  const second = await answerWith(page, "4");
  const third = await answerWith(page, "3");
  expect(stored()).toEqual([`${first} 5`]);

  await page.unroute(decisions);
  await page.context().setOffline(false);
  const pressed = [`${first} 5`, `${second} 4`, `${third} 3`].sort();
  await expect.poll(stored, { timeout: 30_000 }).toEqual(pressed);
  await page.reload();
  await expect(guided(page)).toHaveAttribute("data-ready", "true", { timeout: 60_000 });
  await expect(guided(page).getByRole("button", { name: /^Cells/ })).toHaveAccessibleName(
    "Cells 3 of 4",
  );
  expect(stored()).toEqual(pressed);
});
