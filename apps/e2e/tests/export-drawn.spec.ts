import { readFileSync } from "node:fs";
import { draw, openLayer, shapes, stageOf, storedShapes, verticesOf } from "./draw-steps.ts";
import { expect, test } from "./harness.ts";
import { annotateTask, projectWithSlide, unzip } from "./path-steps.ts";

test.use({ viewport: { width: 1440, height: 900 } });

interface Layer {
  features: { geometry: { type: string; coordinates: number[][][] } }[];
}

const outlinesOf = (layer: Layer) =>
  layer.features
    .map(({ geometry }) =>
      (geometry.coordinates[0] ?? [])
        .slice(0, -1)
        .map(([x = 0, y = 0]) => `${Math.round(x)} ${Math.round(y)}`)
        .join(" "),
    )
    .sort();

test("the GeoJSON export and the signed off dataset hold exactly the shapes that were drawn", async ({
  page,
  researcher,
}) => {
  test.setTimeout(300_000);
  const { projectId, slideId } = await projectWithSlide(page, "Export path");
  const taskId = await annotateTask(page, projectId, slideId, [researcher.me]);
  await openLayer(page, `/projects/${projectId}/slides/${slideId}?task=${taskId}&tab=objects`);
  await draw(page, [
    [200, 150],
    [420, 170],
    [380, 360],
    [220, 330],
  ]);
  await expect(shapes(page)).toHaveCount(1);
  await draw(page, [
    [500, 200],
    [640, 210],
    [600, 340],
  ]);
  await expect(shapes(page)).toHaveCount(2);
  await draw(page, [
    [300, 450],
    [420, 460],
    [380, 560],
  ]);
  await expect(shapes(page)).toHaveCount(3);
  await page.keyboard.press("Control+z");
  await expect(shapes(page)).toHaveCount(2);
  const drawn = await verticesOf(page);
  await expect.poll(() => storedShapes(taskId)).toEqual(drawn);
  await expect(stageOf(page)).toHaveAttribute("data-save-state", "saved");

  await page.keyboard.press("Escape");
  await page.getByTestId("export-menu").click();
  const slideFile = page.waitForEvent("download");
  await page.getByTestId("export-geojson").click();
  const layer = JSON.parse(readFileSync(await (await slideFile).path(), "utf8")) as Layer;
  expect(outlinesOf(layer)).toEqual(drawn);

  await page.getByTestId("mark-slide-checked").click();
  await page.getByRole("button", { name: "Sign off", exact: true }).click();
  await expect(page.getByTestId("annotate-task-panel")).toHaveAttribute("data-step", "signed-off");
  await page.getByTestId("export-menu").click();
  const dataset = page.waitForEvent("download");
  await page.getByTestId("export-training-dataset").click();
  const zip = await (await dataset).path();
  const names = unzip(zip, "-Z1")
    .split("\n")
    .filter((name) => name.endsWith(".geojson"));
  expect(names).toHaveLength(1);
  expect(outlinesOf(JSON.parse(unzip(zip, "-p", names[0] ?? "")) as Layer)).toEqual(drawn);
});
