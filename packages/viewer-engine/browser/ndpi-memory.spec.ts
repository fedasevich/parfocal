import { expect, type Page, test } from "@playwright/test";
import { fixtureAvailability } from "../../golden-images/render/viv-harness.ts";
import { harnessUrl } from "./cdp.ts";

const slideFile = "CMU-1.ndpi";
const workerLimitMiB = 200;
const availability = fixtureAvailability(slideFile);

interface MemoryResult {
  readonly breakdown: readonly {
    readonly bytes: number;
    readonly attribution: readonly { readonly scope: string }[];
  }[];
}

async function decodeWorkerMiB(page: Page): Promise<number> {
  const { breakdown } = await page.evaluate(() =>
    (
      performance as unknown as { measureUserAgentSpecificMemory: () => Promise<MemoryResult> }
    ).measureUserAgentSpecificMemory(),
  );
  const held = breakdown
    .filter((part) => part.attribution.some((owner) => owner.scope.includes("Worker")))
    .map((part) => part.bytes / (1024 * 1024));
  console.log(`decode workers hold ${held.map((size) => size.toFixed(0)).join(", ")} MiB`);
  return held.reduce((sum, size) => sum + size, 0);
}

test(`a long pan on an NDPI slide keeps the decode workers below ${workerLimitMiB} MiB`, async ({
  page,
}) => {
  test.setTimeout(180_000);
  if (availability.status === "missing" && availability.required) {
    throw new Error(availability.message);
  }
  test.skip(
    availability.status === "missing",
    availability.status === "missing" ? availability.message : "",
  );
  await page.goto(harnessUrl("/app/pan.html"));
  await page.waitForFunction(() => window.panHarness !== undefined);
  await page.evaluate(
    (url) =>
      window.panHarness.open({
        url,
        formatId: "hamamatsu-ndpi",
        workers: 6,
        reader: "shared-bytes",
        magnification: 20,
        x: 12_000,
        y: 14_000,
      }),
    harnessUrl(`/cache/${slideFile}`),
  );
  const run = await page.evaluate(() =>
    window.panHarness.pan(
      [
        { dx: 60, dy: 0, frames: 220 },
        { dx: 0, dy: 60, frames: 40 },
        { dx: -60, dy: 0, frames: 220 },
        { dx: 0, dy: 60, frames: 40 },
        { dx: 60, dy: 0, frames: 220 },
      ],
      90_000,
    ),
  );
  expect(run.errors).toEqual([]);
  expect(run.decode?.completed ?? 0).toBeGreaterThan(300);
  expect(await decodeWorkerMiB(page)).toBeLessThan(workerLimitMiB);
});
