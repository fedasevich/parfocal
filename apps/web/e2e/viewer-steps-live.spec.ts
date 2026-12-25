import { expect, type Page, test } from "./a11y.ts";

const p07 = "00000000-0000-4000-8003-000000000007";
const tumor044 = "00000000-0000-4000-8005-000000000005";
const rt14 = "00000000-0000-4000-8007-000000000014";
const a1 = "00000000-0000-4000-8005-000000000001";

test.use({ viewport: { width: 1440, height: 900 } });

const taskSlide = `/projects/${p07}/slides/${tumor044}?task=${rt14}&mode=review&as=DH`;

async function ready(page: Page) {
  await expect(page.getByTestId("slide-stage")).toHaveAttribute("data-state", "ready", {
    timeout: 20_000,
  });
}

const magnification = async (page: Page) => {
  const label = (await page.getByTestId("magnification-bar").getAttribute("aria-label")) ?? "";
  return Number(/(\d+(?:\.\d+)?)/.exec(label)?.[1] ?? Number.NaN);
};

test("E and Q step to the next and previous slide of the task", async ({ page }) => {
  await page.goto(taskSlide);
  await ready(page);
  const progress = page.getByTestId("slide-progress");
  await expect(progress).toContainText("Slide 9 of 12");
  await page.keyboard.press("e");
  await expect(page).not.toHaveURL(new RegExp(tumor044));
  const next = new URL(page.url()).pathname;
  await ready(page);
  await expect(progress).toContainText("Slide 9 of 12");
  await page.keyboard.press("q");
  await expect(page).not.toHaveURL(new RegExp(next));
});

test("the progress popover shows the task, the slide and the way to the neighbours", async ({
  page,
}) => {
  await page.goto(taskSlide);
  await ready(page);
  await page.getByTestId("progress-trigger").click();
  const popover = page.getByRole("dialog", { name: "Review progress" });
  await expect(popover).toBeVisible();
  await expect(popover).toContainText("Task RT-14");
  await expect(popover).toContainText("Round 2");
  await expect(popover.getByRole("button", { name: "Whole slide" })).toBeVisible();
  const spill = await popover.evaluate((dialog) => {
    const box = dialog.parentElement?.getBoundingClientRect();
    const content = dialog.getBoundingClientRect();
    return box ? content.right - box.right : Number.POSITIVE_INFINITY;
  });
  expect(spill).toBeLessThanOrEqual(0);
  await popover.getByRole("button", { name: "Next slide" }).click();
  await expect(page).not.toHaveURL(new RegExp(tumor044));
});

test("Go to on a comment thread moves the camera to its area", async ({ page }) => {
  await page.goto(`/projects/${p07}/slides/${a1}?task=${rt14}&mode=review&as=DH`);
  await ready(page);
  await page.getByTestId("stage-inspector").getByRole("tab", { name: "Comments" }).click();
  const before = await magnification(page);
  await page.getByRole("button", { name: "Go to T2" }).click();
  await expect.poll(() => magnification(page), { timeout: 15_000 }).toBeGreaterThan(before);
  expect(await magnification(page)).toBeGreaterThan(10);
});
