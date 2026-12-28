import { expect, test } from "./a11y.ts";

const p07 = "00000000-0000-4000-8003-000000000007";

test("a key in the slide filter takes under 30 ms with 600 slides @budget", async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto(`/projects/${p07}?tab=slides&as=DH&bulk=600`);
  const rows = page.getByTestId("slide-row");
  await expect.poll(() => rows.count(), { timeout: 45_000 }).toBeGreaterThanOrEqual(600);
  const times = await page
    .getByRole("searchbox", { name: "Filter by slide, file or folder" })
    .evaluate(async (node) => {
      const input = node as HTMLInputElement;
      const native = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value");
      const taken: number[] = [];
      const settle = () => new Promise((resolve) => setTimeout(resolve, 600));
      input.focus();
      await settle();
      let longest = 0;
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) longest = Math.max(longest, entry.duration);
      }).observe({ type: "longtask" });
      for (const value of ["b", "bu", "bul", "bulk", "bulk_", "bulk_0", "bulk_00", "bulk_005"]) {
        const started = performance.now();
        native?.set?.call(input, value);
        input.dispatchEvent(new Event("input", { bubbles: true }));
        await Promise.resolve();
        input.getBoundingClientRect();
        document.body.getBoundingClientRect();
        taken.push(performance.now() - started);
        await settle();
      }
      return { taken, longest };
    });
  const sorted = [...times.taken].sort((a, b) => a - b);
  console.log(
    `per key ms: ${times.taken.map((time) => time.toFixed(1)).join(" ")}, longest task ${times.longest}`,
  );
  expect(sorted[Math.floor(sorted.length / 2)]).toBeLessThan(30);
  await expect.poll(() => rows.count()).toBeLessThan(200);
  await page.getByTestId("select-all-slides").click();
  await expect(page.getByTestId("slide-selection-count")).toHaveText(
    `${await rows.count()} slides selected`,
  );
});
