import { expect, type Page } from "./a11y.ts";

export async function settledCamera(page: Page) {
  let last = "";
  let steady = 0;
  await expect
    .poll(
      async () => {
        const now = (await page.getByTestId("slide-host").getAttribute("data-camera")) ?? "";
        steady = now !== "" && now === last ? steady + 1 : 0;
        last = now;
        return steady >= 3;
      },
      { intervals: [150] },
    )
    .toBe(true);
  const [x = 0, y = 0, zoom = 0] = last.split(",").map(Number);
  return { x, y, zoom };
}

export async function slidePoint(page: Page, at: { x: number; y: number }) {
  const camera = await settledCamera(page);
  const box = await page.getByTestId("slide-host").boundingBox();
  if (box === null) throw new Error("the slide has no box");
  const scale = 2 ** camera.zoom;
  return {
    x: box.x + (at.x - camera.x) * scale + box.width / 2,
    y: box.y + (at.y - camera.y) * scale + box.height / 2,
  };
}
