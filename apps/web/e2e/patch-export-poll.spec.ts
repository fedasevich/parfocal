import { expect, test } from "./a11y.ts";

const p07 = "00000000-0000-4000-8003-000000000007";
const annotateTask = "00000000-0000-4000-8007-000000000021";
const withResults = "00000000-0000-4000-8005-000000000005";

test.use({ viewport: { width: 1440, height: 900 } });

test("one lost answer while the patches are cut does not end the wait", async ({ page }) => {
  test.setTimeout(90_000);
  await page.addInitScript(() => {
    const original = window.fetch.bind(window);
    const lost = { polls: 0 };
    Object.assign(window, { lost });
    window.fetch = (input, init) => {
      const url = typeof input === "string" ? input : input instanceof Request ? input.url : "";
      if (/\/patch-exports\/[^/]+\/status$/.test(url) && lost.polls === 0) {
        lost.polls += 1;
        return Promise.reject(new TypeError("Failed to fetch"));
      }
      return original(input, init);
    };
  });
  await page.goto(`/projects/${p07}/slides/${withResults}?task=${annotateTask}&tab=objects&as=DH`);
  await expect(page.getByTestId("slide-stage")).toHaveAttribute("data-state", "ready", {
    timeout: 20_000,
  });
  const base = `/api/review-tasks/${annotateTask}/slides/${withResults}`;
  await page.evaluate(async (path) => {
    await fetch(`${path}/check`, { method: "POST" });
    await fetch(`${path}/sign-off`, { method: "POST" });
  }, base);
  await page.getByTestId("export-menu").click();
  await page.getByTestId("export-patches").click();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Cut the patches" }).click();
  await page.waitForFunction(
    () => (window as unknown as { lost: { polls: number } }).lost.polls === 1,
  );
  expect((await download).suggestedFilename()).toMatch(/patches\.zip$/);
  await expect(page.getByTestId("patch-export-refusal")).toHaveCount(0);
});
