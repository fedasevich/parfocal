import { expect, type Page, test } from "./a11y.ts";

const p07 = "00000000-0000-4000-8003-000000000007";
const rt14 = "00000000-0000-4000-8007-000000000014";

const startInTheViewer = (page: Page) =>
  page.addInitScript(() => {
    const real = window.fetch.bind(window);
    window.fetch = async (input, init) => {
      const response = await real(input, init);
      const url = new URL(input instanceof Request ? input.url : String(input), location.href);
      if (!/\/api\/review-tasks\/[^/]+$/.test(url.pathname) || !response.ok) return response;
      return Response.json({ ...(await response.json()), start_mode: "viewer" });
    };
  });

test("a review opened from the Review tasks list has a current object, and J steps on", async ({
  page,
}) => {
  await page.goto(`/projects/${p07}?tab=tasks`);
  await page
    .getByTestId("task-row")
    .filter({ hasText: "RT-14" })
    .getByRole("button", { name: "More actions for RT-14" })
    .click();
  await page.getByRole("menuitem", { name: "Slides" }).click();
  await expect(page).toHaveURL(/mode=guided/);
  const panel = page.getByTestId("stage-review-objects");
  await expect(panel).toHaveAttribute("data-ready", "true", { timeout: 25_000 });
  await expect(panel).toHaveAttribute("data-current", /.+/);
  const start = page.getByRole("button", { name: "Got it, start" });
  if (await start.isVisible()) await start.click();
  const first = (await panel.getAttribute("data-current")) ?? "";
  await page.keyboard.press("j");
  await expect(panel).not.toHaveAttribute("data-current", first);
  await expect(panel).toHaveAttribute("data-current", /.+/);
});

test("a task that starts in the full viewer opens there and not in the guided review", async ({
  page,
}) => {
  await startInTheViewer(page);
  await page.goto(`/tasks/${rt14}`);
  await expect(page).toHaveURL(/mode=review/, { timeout: 20_000 });
  await expect(page.getByTestId("stage-review-objects")).toBeVisible({ timeout: 25_000 });
});

test("a task that starts in the guided review opens there", async ({ page }) => {
  await page.goto(`/tasks/${rt14}`);
  await expect(page).toHaveURL(/mode=guided/, { timeout: 20_000 });
});
