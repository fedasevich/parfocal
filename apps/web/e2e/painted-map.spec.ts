import { expect, type Locator, type Page, test } from "./a11y.ts";

const p07 = "00000000-0000-4000-8003-000000000007";
const tumor044 = "00000000-0000-4000-8005-000000000005";

async function openReviewSlide(page: Page): Promise<Locator> {
  await page.goto(`/projects/${p07}/slides/${tumor044}?mode=look&as=DH`);
  const stage = page.getByTestId("slide-stage");
  await expect(stage).toHaveAttribute("data-state", "ready", { timeout: 30_000 });
  return stage;
}

async function paintAcross(page: Page, stage: Locator): Promise<void> {
  const box = await stage.boundingBox();
  if (box === null) throw new Error("The slide stage has no box");
  const y = box.y + box.height / 2;
  await page.mouse.move(box.x + box.width * 0.4, y);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.6, y, { steps: 10 });
  await page.mouse.up();
}

const paintedOf = async (panel: Locator) => Number(await panel.getAttribute("data-painted"));

test("a painted map is painted, saved, reloaded and opened again", async ({ page }) => {
  test.setTimeout(90_000);
  const stage = await openReviewSlide(page);
  await page.getByTestId("stage-inspector").getByRole("tab", { name: "Display" }).click();
  const panel = page.getByTestId("painted-map");
  await page.getByTestId("painted-map-toggle").click();
  await expect(panel).toHaveAttribute("data-open", "on");
  await expect(panel).toHaveAttribute("data-painted", "0");

  await paintAcross(page, stage);
  await expect.poll(() => paintedOf(panel)).toBeGreaterThan(0);
  await expect(panel).toHaveAttribute("data-dirty", "yes");
  await expect(page.getByTestId("painted-map-picture")).toBeVisible();
  const painted = await paintedOf(panel);

  await page.getByTestId("painted-map-name").fill("Tumor edge");
  await page.getByTestId("painted-map-save").click();
  await expect(panel).toHaveAttribute("data-version", "1");
  await expect(panel).toHaveAttribute("data-dirty", "no");

  await page.reload();
  await expect(page.getByTestId("slide-stage")).toHaveAttribute("data-state", "ready", {
    timeout: 30_000,
  });
  await page.getByTestId("stage-inspector").getByRole("tab", { name: "Display" }).click();
  await page.getByTestId("painted-map-toggle").click();
  const list = page.getByTestId("painted-map-list");
  await expect(list).toBeEnabled();
  await list.click();
  await expect(page.getByRole("option")).toHaveCount(2);
  await page.getByRole("option", { name: "Tumor edge (v1)" }).click();
  await expect(panel).toHaveAttribute("data-version", "1");
  await expect.poll(() => paintedOf(panel)).toBe(painted);
});

test("a scratch map is deleted from the layers after a confirm", async ({ page }) => {
  test.setTimeout(90_000);
  const stage = await openReviewSlide(page);
  await page.getByTestId("stage-inspector").getByRole("tab", { name: "Display" }).click();
  const panel = page.getByTestId("painted-map");
  await page.getByTestId("painted-map-toggle").click();
  await paintAcross(page, stage);
  await expect.poll(() => paintedOf(panel)).toBeGreaterThan(0);
  await page.getByTestId("painted-map-name").fill("Scratch");
  await page.getByTestId("painted-map-save").click();
  await expect(panel).toHaveAttribute("data-version", "1");
  await expect(page.getByTestId("painted-map-list")).toBeEnabled();

  await page.getByTestId("painted-map-delete").click();
  const confirm = page.getByRole("dialog", { name: "Delete Scratch?" });
  await expect(confirm).toBeVisible();
  await confirm.getByRole("button", { name: "Delete map" }).click();
  await expect(confirm).toBeHidden();
  await expect(panel).toHaveAttribute("data-version", "0");
  await expect(panel).toHaveAttribute("data-painted", "0");
  await expect(page.getByTestId("painted-map-list")).toBeDisabled();
  await expect(page.getByTestId("painted-map-delete")).toBeDisabled();
});
