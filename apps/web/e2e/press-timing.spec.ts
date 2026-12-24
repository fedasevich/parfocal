import { expect, type Page, test } from "./a11y.ts";
import { armPressTiming, pressTimingResult } from "./press-timing.ts";

const p07 = "00000000-0000-4000-8003-000000000007";
const rt14 = "00000000-0000-4000-8007-000000000014";
const a1 = "00000000-0000-4000-8005-000000000001";
const cellsSlide = "00000000-0000-4000-8005-000000000008";
const rounds = 5;
const throttle = Number(process.env["PARFOCAL_PRESS_THROTTLE"] ?? 1);
const softwareRenderingBudgetMs = 300;
const budgetMs = process.env["CI"] ? softwareRenderingBudgetMs : 100;
const extraObjects = Number(process.env["PARFOCAL_PRESS_EXTRA"] ?? 0);

test.use({ viewport: { width: 1440, height: 900 } });

async function slowCpu(page: Page) {
  if (throttle === 1) return;
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: throttle });
}

async function crowd(page: Page, extra: number, kind: "region" | "cell") {
  if (extra === 0) return;
  await page.addInitScript(
    ({ count, kind }) => {
      const real = window.fetch.bind(window);
      window.fetch = async (input, init) => {
        const url = input instanceof Request ? input.url : String(input);
        const method = input instanceof Request ? input.method : (init?.method ?? "GET");
        const path = new URL(url, window.location.href).pathname;
        const response = await real(input, init);
        if (method !== "GET") return response;
        const isObjects = /\/slides\/[^/]+\/objects$/.test(path);
        const isDecisions = /\/slides\/[^/]+\/decisions$/.test(path);
        if (!isObjects && !isDecisions) return response;
        const body = (await response.json()) as { objects: unknown[] } & unknown[];
        if (isObjects) {
          const first = body.objects.length;
          for (let index = 0; index < count; index += 1) {
            const x = 100 + (index % 50) * 120;
            const y = 100 + Math.floor(index / 50) * 120;
            body.objects.push({
              object: `${kind === "cell" ? "C" : "R"}${first + index + 1}`,
              kind,
              number: first + index + 1,
              class_name: "Tumor",
              score: 0.5,
              size_mm: 1,
              other_class: null,
              outline: kind === "cell" ? null : [x, y, x + 80, y, x + 80, y + 80, x, y + 80],
            });
          }
        } else {
          const first = body.length;
          for (let index = 0; index < count; index += 1) {
            body.push({
              object: `${kind === "cell" ? "C" : "R"}${first + index + 1}`,
              kind,
              number: first + index + 1,
              style: "agree-disagree",
              answer: "agree",
              answer_class_id: null,
              value: "agree",
              reasons: [],
              reason_class_id: null,
              note: null,
              updated_at: "2026-10-15T10:58:00+02:00",
            });
          }
        }
        return new Response(JSON.stringify(body), {
          status: response.status,
          headers: response.headers,
        });
      };
    },
    { count: extra, kind },
  );
}

test("a decision press paints quickly @budget", async ({ page }) => {
  await slowCpu(page);
  await crowd(page, extraObjects, "region");
  await page.goto(`/projects/${p07}/slides/${a1}?task=${rt14}&mode=guided`);
  const panel = page.getByTestId("stage-review-objects");
  await expect(panel).toHaveAttribute("data-ready", "true", { timeout: 25_000 });
  const start = page.getByRole("button", { name: "Got it, start" });
  if (await start.isVisible()) await start.click();
  const times: number[] = [];
  const longTasks: number[] = [];
  for (let round = 0; round < rounds; round += 1) {
    await armPressTiming(page, {
      selector: '[data-testid="stage-review-objects"]',
      attribute: "data-current",
    });
    await page.keyboard.press("k");
    const timing = await pressTimingResult(page);
    times.push(Math.round(timing.paintMs));
    longTasks.push(Math.round(timing.longTasksMs));
    await page.waitForTimeout(400);
  }
  console.log(
    `PRESS extra ${extraObjects} decision paint ms ${times.join(",")} long tasks ms ${longTasks.join(",")}`,
  );
  if (throttle === 1) expect(Math.min(...times)).toBeLessThan(budgetMs);
});

test("a cell retype press paints quickly @budget", async ({ page }) => {
  await slowCpu(page);
  await crowd(page, extraObjects, "cell");
  await page.goto(`/projects/${p07}/slides/${cellsSlide}?task=${rt14}&object=C2`);
  await expect(page.getByTestId("slide-stage")).toHaveAttribute("data-state", "ready", {
    timeout: 20_000,
  });
  const panel = page.getByTestId("stage-review-objects");
  await expect(panel).toHaveAttribute("data-current", "C2");
  const times: number[] = [];
  const longTasks: number[] = [];
  const keys = ["4", "3", "4", "3", "4"];
  for (const key of keys) {
    await armPressTiming(page, {
      selector: '[data-testid="cell-type-bar"]',
      attribute: "data-chosen",
    });
    await page.keyboard.press(key);
    const timing = await pressTimingResult(page);
    times.push(Math.round(timing.paintMs));
    longTasks.push(Math.round(timing.longTasksMs));
    await page.waitForTimeout(400);
  }
  console.log(
    `PRESS extra ${extraObjects} retype paint ms ${times.join(",")} long tasks ms ${longTasks.join(",")}`,
  );
  if (throttle === 1) expect(Math.min(...times)).toBeLessThan(budgetMs);
});
