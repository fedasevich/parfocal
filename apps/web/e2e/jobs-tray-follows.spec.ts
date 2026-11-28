import { expect, type Page, test } from "./a11y.ts";

const tray = (page: Page) => page.getByRole("dialog", { name: "Jobs" });
const pollTime = { timeout: 9_000 };

async function moveRun(page: Page, phase: "queued" | "running" | "done") {
  const status = await page.evaluate(
    async (next) =>
      (
        await fetch("http://127.0.0.1:9161/e2e/api/fake/started-run-phase", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ phase: next }),
        })
      ).status,
    phase,
  );
  expect(status).toBe(200);
}

test("the open tray follows a started run from queued to running to done", async ({ page }) => {
  await page.goto("/projects/00000000-0000-4000-8003-000000000007/run-model?scene=started");
  await expect(tray(page)).toContainText("Starting ·");
  await moveRun(page, "queued");
  await expect(tray(page)).toContainText("Waiting to start", pollTime);
  await expect(tray(page)).not.toContainText("Starting ·");
  await moveRun(page, "running");
  await expect(tray(page)).toContainText("Starting ·", pollTime);
  await expect(tray(page)).not.toContainText("Waiting to start");
  await moveRun(page, "done");
  await expect(tray(page)).not.toContainText("Starting ·", pollTime);
  await expect(tray(page).getByText("Done", { exact: true })).toHaveCount(4, pollTime);
});

test("with only finished jobs no My jobs request is sent over 40 seconds", async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Jobs, 2 running" })).toBeVisible();
  await page.evaluate(() =>
    fetch("http://127.0.0.1:9161/e2e/api/fake/jobs-settled", { method: "POST" }),
  );
  await expect(page.getByRole("button", { name: "Jobs, 0 running" })).toBeVisible({
    timeout: 9_000,
  });
  await page.waitForTimeout(1_000);
  let requests = 0;
  page.on("request", (request) => {
    if (new URL(request.url()).pathname === "/api/me/jobs") requests += 1;
  });
  await page.waitForTimeout(40_000);
  expect(requests).toBe(0);
});
