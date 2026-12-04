import { expect, test } from "@playwright/test";

test("a dropdown list has room around its rows and shows names longer than its button", async ({
  page,
}) => {
  await page.goto(
    "/iframe.html?id=controls-select--long-names&viewMode=story&globals=a11y.manual:!true",
  );
  const list = page.locator("[data-slot=select-content]");
  await expect(list).toBeVisible();
  await list.evaluate((element) =>
    Promise.all(element.getAnimations().map((animation) => animation.finished)),
  );
  const frame = await list.boundingBox();
  const rows = page.locator("[data-slot=select-item]");
  await expect(rows).toHaveCount(3);
  for (const row of await rows.all()) {
    const box = await row.boundingBox();
    expect(box && frame).not.toBeNull();
    if (box === null || frame === null) return;
    expect(box.x - frame.x).toBeGreaterThanOrEqual(6);
    expect(frame.x + frame.width - (box.x + box.width)).toBeGreaterThanOrEqual(6);
    expect(await row.evaluate((item) => item.scrollWidth - item.clientWidth)).toBe(0);
  }
  expect(await list.evaluate((item) => item.scrollWidth - item.clientWidth)).toBe(0);
});
