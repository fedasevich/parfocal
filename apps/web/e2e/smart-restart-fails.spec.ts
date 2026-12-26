import { expect, test } from "./a11y.ts";

test("a restart of the model that fails says so and offers to start it again", async ({ page }) => {
  test.setTimeout(60_000);
  await page.addInitScript(() => Object.assign(window, { __parfocalFakeFailedStarts: 2 }));
  await page.goto(
    "/projects/00000000-0000-4000-8003-000000000007/slides/00000000-0000-4000-8005-000000000005?mode=annotate&as=DH",
  );
  const stage = page.getByTestId("slide-stage");
  await expect(stage).toHaveAttribute("data-state", "ready", { timeout: 25_000 });
  await page.keyboard.press("s");
  await expect(stage).toHaveAttribute("data-tool", "smart");
  const box = await stage.boundingBox();
  if (box === null) throw new Error("no stage");
  const centre = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  await page.mouse.click(centre.x, centre.y);
  const status = page.getByTestId("smart-status");
  await expect(status).toContainText("Not loaded");
  await status.evaluate((notice: HTMLElement) => notice.setAttribute("data-seen", ""));
  await page.getByTestId("smart-start-model").click();
  await expect(page.locator('[data-testid="smart-status"]:not([data-seen])')).toContainText(
    "Not loaded",
  );
  await page.getByTestId("smart-start-model").click();
  await expect(status).toHaveCount(0);
  await page.mouse.click(centre.x, centre.y);
  await expect(page.getByTestId("smart-layer")).toHaveAttribute("data-live", "1");
});
