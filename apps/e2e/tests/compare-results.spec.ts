import type { Page } from "@playwright/test";
import { expect, test } from "./harness.ts";
import { projectWithSlide, uploadResult } from "./path-steps.ts";
import { box, polygon, type Ring } from "./region-steps.ts";

test.use({ viewport: { width: 1440, height: 900 } });

const fileOf = (regions: Ring[]) =>
  Buffer.from(
    JSON.stringify({
      format: "parfocal-results",
      version: 1,
      objects: regions.map((ring) => ({
        kind: "region",
        geometry: polygon(ring),
        class: "Tumor",
        score: 0.8,
      })),
    }),
  );

async function restingCamera(page: Page): Promise<number[]> {
  const read = async () => (await page.getByTestId("slide-host").getAttribute("data-camera")) ?? "";
  let last = await read();
  await expect
    .poll(
      async () => {
        const before = last;
        last = await read();
        return last !== "" && last === before;
      },
      { intervals: [400] },
    )
    .toBe(true);
  return last.split(",").map(Number);
}

function near(camera: number[], place: number[]): void {
  const [x = 0, y = 0, zoom = 0] = camera;
  const [wantedX = 0, wantedY = 0, wantedZoom = 0] = place;
  expect(
    Math.hypot(x - wantedX, y - wantedY),
    `${camera.join()} against ${place.join()}`,
  ).toBeLessThan(5);
  expect(Math.abs(zoom - wantedZoom)).toBeLessThan(0.02);
}

async function ready(page: Page): Promise<void> {
  await expect(page.getByTestId("slide-stage")).toHaveAttribute("data-state", "ready", {
    timeout: 60_000,
  });
}

async function chooseSet(page: Page, side: "left" | "right", name: RegExp): Promise<void> {
  await page.getByTestId(`pane-set-${side}`).click();
  await page.getByRole("option").filter({ hasText: name, visible: true }).click();
  await expect(page.getByRole("listbox").filter({ visible: true })).toHaveCount(0);
}

test("a researcher compares two result sets of one slide and comes back to the same place", async ({
  page,
  researcher,
}) => {
  test.setTimeout(300_000);
  expect(researcher.me).not.toBe("");
  const { projectId, slideId } = await projectWithSlide(page, "Two result sets");
  const first = await uploadResult(
    page,
    projectId,
    slideId,
    "first-model.parfocal.json",
    fileOf([box(400, 400, 700, 700)]),
  );
  const second = await uploadResult(
    page,
    projectId,
    slideId,
    "second-model.parfocal.json",
    fileOf([box(450, 450, 800, 800), box(1200, 900, 1500, 1200), box(300, 1500, 500, 1700)]),
  );
  expect(second).not.toBe(first);

  await page.goto(`/projects/${projectId}/slides/${slideId}`);
  await ready(page);
  const stage = await page.getByTestId("slide-stage").boundingBox();
  if (stage === null) throw new Error("the slide has no box");
  await restingCamera(page);
  await page.mouse.move(stage.x + stage.width * 0.4, stage.y + stage.height * 0.4);
  await page.mouse.wheel(0, -400);
  await expect(page).toHaveURL(/[?&]z=/);
  const place = await restingCamera(page);

  await page.getByTestId("rail-compare").click();
  await expect(page).toHaveURL(/layout=compare/);
  const left = page.locator('[data-pane="left"]');
  const right = page.locator('[data-pane="right"]');
  await expect(right).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("listbox").filter({ visible: true })).toHaveCount(0);
  await chooseSet(page, "right", /second-model/);
  await chooseSet(page, "left", /first-model/);
  const bothShown = async () => {
    await expect(left).toHaveAttribute("data-set", first);
    await expect(right).toHaveAttribute("data-set", second);
    await expect(right).toHaveAccessibleName("Right: Slide 1 · H&E");
    await expect(page.getByTestId("result-set-regions")).toHaveAttribute("data-regions", "1");
    await expect(right.getByTestId("still-engine")).toHaveAttribute("data-objects", "3");
  };
  await bothShown();
  near(await restingCamera(page), place);

  await page.reload();
  await ready(page);
  await bothShown();
  near(await restingCamera(page), place);

  await page.getByTestId("rail-compare").click();
  await expect(page).not.toHaveURL(/layout=/);
  await expect(right).toHaveCount(0);
  near(await restingCamera(page), place);
});
