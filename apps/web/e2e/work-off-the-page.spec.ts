import { expect, test } from "./a11y.ts";
import { openCompare, openCompareOptions } from "./compare-open.ts";

test("lining up two slides runs in a worker that ends with the answer", async ({ page }) => {
  test.setTimeout(60_000);
  const opened: string[] = [];
  const closed: string[] = [];
  page.on("worker", (worker) => {
    if (!worker.url().includes("registration")) return;
    opened.push(worker.url());
    worker.on("close", () => closed.push(worker.url()));
  });
  await openCompare(page);
  await openCompareOptions(page);
  await page.getByRole("button", { name: "Line up automatically" }).click();
  await expect(page.getByTestId("alignment-status")).toContainText(
    /Proposed from the overviews|No clear match/,
  );
  await expect.poll(() => closed.length).toBe(1);
  expect(opened).toHaveLength(1);
});
