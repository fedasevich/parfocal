import { expect, type Page, test } from "./a11y.ts";

const p07 = "00000000-0000-4000-8003-000000000007";
const annotateTask = "00000000-0000-4000-8007-000000000021";
const withResults = "00000000-0000-4000-8005-000000000005";
const tumor = "00000000-0000-4000-8021-000000000001";
const lymphocyte = "00000000-0000-4000-8021-000000000002";
const mitosis = "00000000-0000-4000-8021-000000000003";

type Batch = {
  changes: { object: string; class_id: string | null }[];
  added?: unknown[];
  removed?: { id: string }[];
};

type Slow = { hold: (method: string, end: string) => void; release: () => void; held: number };

test.use({ viewport: { width: 1440, height: 900 } });

const cell = (page: Page, object: string) =>
  page.locator(`[data-testid="ai-object"][data-object="${object}"]`);

const row = (page: Page, object: string) =>
  page.getByTestId("task-object").filter({ hasText: new RegExp(`^${object}(?!\\d)`) });

async function openTaskSlide(page: Page) {
  await page.addInitScript(() => {
    const original = window.fetch.bind(window);
    let rule: { method: string; end: string } | null = null;
    let free: (() => void)[] = [];
    const slow = {
      held: 0,
      hold: (method: string, end: string) => {
        rule = { method, end };
      },
      release: () => {
        rule = null;
        for (const go of free) go();
        free = [];
      },
    };
    Object.assign(window, { slowApi: slow });
    window.fetch = async (input, init) => {
      const url = typeof input === "string" ? input : input instanceof Request ? input.url : "";
      const method = init?.method ?? (input instanceof Request ? input.method : "GET");
      const matched =
        rule !== null &&
        rule.method === method &&
        new URL(url, location.href).pathname.endsWith(rule.end);
      const answer = await original(input, init);
      if (matched && rule !== null) {
        slow.held += 1;
        await new Promise<void>((resolve) => {
          free.push(resolve);
        });
      }
      return answer;
    };
  });
  await page.goto(`/projects/${p07}/slides/${withResults}?task=${annotateTask}&as=DH`);
  const stage = page.getByTestId("slide-stage");
  await expect(stage).toHaveAttribute("data-state", "ready", { timeout: 40_000 });
  await expect(stage).toHaveAttribute("data-annotations", "loaded");
  await expect(page.getByTestId("ai-object")).toHaveCount(6);
  await page.keyboard.press("v");
}

const hold = (page: Page, method: string, end: string) =>
  page.evaluate(
    ([kind, tail]) => (window as unknown as { slowApi: Slow }).slowApi.hold(kind, tail),
    [method, end] as const,
  );

const release = (page: Page) =>
  page.evaluate(() => (window as unknown as { slowApi: Slow }).slowApi.release());

const heldAnswers = (page: Page) =>
  page.evaluate(() => (window as unknown as { slowApi: Slow }).slowApi.held);

const isBatch = (method: string, url: string) => method === "POST" && url.endsWith("/ai-changes");

test("undo right after a split takes the new part away although the split is still saving", async ({
  page,
}) => {
  test.setTimeout(60_000);
  const sent: Batch[] = [];
  page.on("request", (request) => {
    if (isBatch(request.method(), request.url())) sent.push(request.postDataJSON() as Batch);
  });
  await openTaskSlide(page);
  await row(page, "C1").click();
  await page.keyboard.press("j");
  await page.keyboard.press("Shift+j");
  await expect(cell(page, "C1")).toHaveAttribute("data-selected", "true");
  let last = await cell(page, "C1").boundingBox();
  await expect(async () => {
    const box = await cell(page, "C1").boundingBox();
    const still = box !== null && last !== null && Math.abs(box.x - last.x) < 0.5;
    last = box;
    expect(still).toBe(true);
  }).toPass({ intervals: [200] });
  if (last === null) throw new Error("The cell is not on screen");
  const box: { x: number; y: number; width: number; height: number } = last;
  await page.getByTestId("split-merge").getByRole("button", { name: "Split", exact: true }).click();
  await expect(page.locator('[data-testid="brush-layer"][data-cut="true"]')).toBeVisible();
  await hold(page, "POST", "/ai-changes");
  const middle = box.x + box.width / 2;
  await page.mouse.move(middle, box.y - 20);
  await page.mouse.down();
  await page.mouse.move(middle, box.y + box.height + 20, { steps: 16 });
  await page.mouse.up();
  await expect(page.getByTestId("ai-notice")).toContainText("C1 is split into 2 parts");
  await page.keyboard.press("ControlOrMeta+z");
  await expect(page.getByTestId("ai-notice")).toContainText("Undid split");
  await release(page);
  await expect.poll(() => sent.length).toBe(2);
  expect(sent[0]?.added).toHaveLength(1);
  expect(sent[1]?.removed).toHaveLength(1);
});

test("two cells confirmed quickly one after another are both confirmed", async ({ page }) => {
  test.setTimeout(60_000);
  await openTaskSlide(page);
  const waiting = page.locator('[data-testid="ai-object"][data-check="unchecked"]');
  const first = (await waiting.nth(0).getAttribute("data-object")) ?? "";
  const second = (await waiting.nth(1).getAttribute("data-object")) ?? "";
  await hold(page, "POST", "/confirm");
  await row(page, first).click();
  await page.keyboard.press("d");
  await expect.poll(() => heldAnswers(page)).toBe(1);
  await row(page, second).click();
  await page.keyboard.press("d");
  await release(page);
  await expect(cell(page, first)).toHaveAttribute("data-check", "confirmed");
  await expect(cell(page, second)).toHaveAttribute("data-check", "confirmed");
});

test("a retype stays on screen when an older reading of the layer arrives after it", async ({
  page,
}) => {
  test.setTimeout(60_000);
  await openTaskSlide(page);
  await hold(page, "GET", "/shared-layer");
  await page.locator('[data-testid="ai-object"][data-check="unchecked"]').first().waitFor();
  const other = page.locator('[data-testid="ai-object"][data-check="unchecked"]').last();
  await row(page, (await other.getAttribute("data-object")) ?? "").click();
  await page.keyboard.press("d");
  await expect.poll(() => heldAnswers(page)).toBe(1);
  await row(page, "C1").click();
  const saved = page.waitForResponse((answer) => isBatch(answer.request().method(), answer.url()));
  await page.keyboard.press("3");
  await saved;
  await expect(row(page, "C1")).toHaveAttribute("data-origin", "ai-edited");
  await cell(page, "C1").evaluate((node) => {
    const seen: string[] = [node.getAttribute("data-class") ?? ""];
    Object.assign(window, { seenClasses: seen });
    new MutationObserver(() => seen.push(node.getAttribute("data-class") ?? "")).observe(node, {
      attributes: true,
      attributeFilter: ["data-class"],
    });
  });
  await release(page);
  await page.waitForTimeout(1_000);
  expect(
    await page.evaluate(() => (window as unknown as { seenClasses: string[] }).seenClasses),
  ).toEqual([mitosis]);
});

test("undo skips a change that the server refused and takes back the one before it", async ({
  page,
}) => {
  test.setTimeout(60_000);
  await openTaskSlide(page);
  await row(page, "C1").click();
  await expect(cell(page, "C1")).toHaveAttribute("data-class", tumor);
  await page.keyboard.press("3");
  await expect(row(page, "C1")).toHaveAttribute("data-origin", "ai-edited");
  await page.evaluate(() => {
    const original = window.fetch.bind(window);
    let left = 1;
    let refused = false;
    const seen = new Promise<void>((resolve) => {
      Object.assign(window, { refuseNow: resolve });
    });
    window.fetch = async (input, init) => {
      const url = typeof input === "string" ? input : input instanceof Request ? input.url : "";
      if (left > 0 && url.includes("/ai-changes")) {
        left -= 1;
        await seen;
        refused = true;
        return new Response(JSON.stringify({ title: "Not now", status: 503 }), {
          status: 503,
          headers: { "Content-Type": "application/problem+json" },
        });
      }
      const method = init?.method ?? (input instanceof Request ? input.method : "GET");
      if (refused && method === "GET") await new Promise((next) => setTimeout(next, 1500));
      return original(input, init);
    };
  });
  await page.keyboard.press("2");
  await expect(cell(page, "C1")).toHaveAttribute("data-class", lymphocyte);
  await page.evaluate(() => (window as unknown as { refuseNow: () => void }).refuseNow());
  await expect(cell(page, "C1")).toHaveAttribute("data-class", mitosis);
  await page.keyboard.press("ControlOrMeta+z");
  await expect(cell(page, "C1")).toHaveAttribute("data-class", tumor);
});
