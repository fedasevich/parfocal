import { expect, type Page, test } from "./a11y.ts";
import { openCompare } from "./compare-open.ts";

const angle = (page: Page, side: string) => page.getByTestId(`rotation-${side}`);

async function typeAngle(page: Page, side: string, degrees: string) {
  const field = angle(page, side);
  await field.click();
  await field.fill(degrees);
  await field.press("Enter");
}

test("rotating the right pane alone keeps the link and only turns that pane", async ({ page }) => {
  test.setTimeout(90_000);
  await openCompare(page);
  await expect(angle(page, "right")).toHaveValue("0");
  await expect(angle(page, "left")).toHaveValue("0");
  await expect(page.getByTestId("turn-together")).not.toBeChecked();
  await page.getByRole("button", { name: "Rotate right pane right" }).click();
  await expect(angle(page, "right")).toHaveValue("15");
  await expect(angle(page, "left")).toHaveValue("0");
  await expect(page.getByRole("switch", { name: "Linked" })).toBeChecked();

  await page.getByRole("switch", { name: "Linked" }).click();
  await page.getByRole("button", { name: "Rotate right pane right" }).click();
  await expect(angle(page, "right")).toHaveValue("30");

  await page.getByRole("button", { name: "Reset right pane rotation" }).click();
  await expect(angle(page, "right")).toHaveValue("0");
});

test("a typed angle turns the left pane alone, or every pane when turned together", async ({
  page,
}) => {
  test.setTimeout(90_000);
  await openCompare(page);

  await typeAngle(page, "left", "37");
  await expect(angle(page, "left")).toHaveValue("37");
  await expect(angle(page, "right")).toHaveValue("0");
  const turned = page.locator('[data-slot="turned-home"]');
  await expect(turned).toBeVisible();
  await expect(turned.getByTestId("engine-turn")).toHaveAttribute("data-rotation", "37");
  await expect(page.getByTestId("turned-home-notice")).toContainText("Turned 37°");

  await page.getByTestId("turn-together").click();
  await typeAngle(page, "left", "47.5");
  await expect(angle(page, "left")).toHaveValue("47.5");
  await expect(angle(page, "right")).toHaveValue("10.5");

  await angle(page, "right").click();
  await angle(page, "right").press("Shift+ArrowUp");
  await angle(page, "right").press("Escape");
  await expect(angle(page, "right")).toHaveValue("25.5");
  await expect(angle(page, "left")).toHaveValue("62.5");

  await typeAngle(page, "right", "not an angle");
  await expect(angle(page, "right")).toHaveValue("25.5");

  await page.getByTestId("turn-together").click();
  await page.getByRole("button", { name: "Back to 0°" }).click();
  await expect(angle(page, "left")).toHaveValue("0");
  await expect(angle(page, "right")).toHaveValue("25.5");
  await expect(turned).toHaveCount(0);
});
