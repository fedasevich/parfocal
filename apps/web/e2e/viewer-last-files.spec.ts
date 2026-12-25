import { expect, type Page, test } from "./a11y.ts";

const p07 = "00000000-0000-4000-8003-000000000007";
const a1 = "00000000-0000-4000-8005-000000000001";
const tumor044 = "00000000-0000-4000-8005-000000000005";
const rt14 = "00000000-0000-4000-8007-000000000014";
const annotateTask = "00000000-0000-4000-8007-000000000021";

test.use({ viewport: { width: 1440, height: 900 } });
test.describe.configure({ timeout: 90_000 });

async function ready(page: Page) {
  const stage = page.getByTestId("slide-stage");
  await expect(stage).toHaveAttribute("data-state", "ready", { timeout: 40_000 });
  return stage;
}

async function failFetch(page: Page, pattern: string, method: string, on: boolean) {
  await page.addInitScript(
    ([source, wanted, start]) => {
      const original = window.fetch.bind(window);
      const fault = { on: start, hits: 0, keys: [] as (string | null)[] };
      Object.assign(window, { fault });
      window.fetch = async (input, init) => {
        const request = input instanceof Request ? input : new Request(input, init);
        const { pathname } = new URL(request.url);
        if (request.method === wanted && new RegExp(source).test(pathname)) {
          fault.keys.push(request.headers.get("Idempotency-Key"));
          if (fault.on) {
            fault.hits += 1;
            throw new TypeError("Failed to fetch");
          }
        }
        return original(input, init);
      };
    },
    [pattern, method, on] as const,
  );
}

type Fault = { on: boolean; hits: number; keys: (string | null)[] };

const setFault = (page: Page, on: boolean) =>
  page.evaluate((next) => {
    (window as unknown as { fault: Fault }).fault.on = next;
  }, on);

const faultOf = (page: Page) => page.evaluate(() => (window as unknown as { fault: Fault }).fault);

const openRunSlide = (page: Page) =>
  page.goto(`/projects/${p07}/slides/${tumor044}?mode=annotate&run=streaming&tab=objects&as=DH`);

test("undo takes back drawn shapes and AI edits in the order they were made", async ({ page }) => {
  await page.goto(`/projects/${p07}/slides/${tumor044}?task=${annotateTask}&as=DH`);
  const stage = await ready(page);
  await expect(stage).toHaveAttribute("data-annotations", "loaded");
  const box = (await stage.boundingBox()) ?? { x: 0, y: 0, width: 0, height: 0 };
  const shapes = page.getByTestId("polygon-shape");
  const first = page.locator('[data-testid="ai-object"][data-object="C1"]');
  await expect(first).toBeVisible();
  const before = await shapes.count();
  const draw = async (left: number) => {
    await page.keyboard.press("p");
    const top = box.y + 560;
    for (const [x, y] of [
      [0, 0],
      [70, 0],
      [70, 60],
      [0, 60],
      [2, 1],
    ] as const)
      await page.mouse.click(box.x + left + x, top + y);
    await page.keyboard.press("Escape");
  };
  await draw(120);
  await expect(shapes).toHaveCount(before + 1);
  await page.keyboard.press("v");
  await page.waitForTimeout(500);
  const cell = await first.boundingBox();
  if (cell === null) throw new Error("C1 is not on screen");
  await page.mouse.click(cell.x + cell.width / 2, cell.y + cell.height / 2);
  await expect(first).toHaveAttribute("data-selected", "true");
  await page.keyboard.press("Delete");
  const notice = page.getByTestId("ai-notice");
  await expect(notice).toContainText(/delete/i);
  await draw(260);
  await expect(shapes).toHaveCount(before + 2);

  await page.keyboard.press("ControlOrMeta+z");
  await expect(shapes).toHaveCount(before + 1);
  await page.keyboard.press("ControlOrMeta+z");
  await expect(notice).toContainText(/^Undid/);
  await expect(shapes).toHaveCount(before + 1);
  await page.keyboard.press("ControlOrMeta+z");
  await expect(shapes).toHaveCount(before);
});

test("one lost answer about a run does not end the wait for it", async ({ page }) => {
  await page.addInitScript(() => {
    const original = window.fetch.bind(window);
    let lost = false;
    window.fetch = async (input, init) => {
      const { pathname } = new URL(
        input instanceof Request ? input.url : String(input),
        location.href,
      );
      if (!lost && /\/model-runs\/[^/]+$/.test(pathname)) {
        lost = true;
        throw new TypeError("Failed to fetch");
      }
      return original(input, init);
    };
  });
  await page.goto(
    `/projects/${p07}/slides/00000000-0000-4000-8005-000000000014?task=${annotateTask}&tab=objects&as=DH&run=streaming`,
  );
  await ready(page);
  await page.getByTestId("start-run-find").click();
  await expect(page.getByTestId("annotate-run")).toHaveAttribute("data-phase", /joined|scoped/, {
    timeout: 40_000,
  });
});

test("the last run that could not be asked for is not called missing", async ({ page }) => {
  await failFetch(page, "/model-runs$", "GET", false);
  await openRunSlide(page);
  await ready(page);
  await setFault(page, true);
  await page.getByTestId("start-run-load").click();
  await expect(page.getByTestId("start-run-notice")).toHaveText(
    "The last run could not be loaded. Try again.",
  );
});

test("a run asked for with other options gets a key of its own", async ({ page }) => {
  await failFetch(page, "/model-runs$", "POST", true);
  await openRunSlide(page);
  await ready(page);
  const find = page.getByTestId("start-run-find");
  const notice = page.getByTestId("start-run-notice");
  await find.click();
  await expect(notice).toHaveText("The run could not start");
  const same = new Set((await faultOf(page)).keys);
  expect(same.size).toBe(1);
  await page.getByTestId("start-run-options").click();
  await page.getByTestId("start-run-scope").click();
  await page.getByRole("option", { name: "What I see now" }).click();
  await setFault(page, false);
  await find.click();
  await expect(page.getByTestId("run-stream")).toBeVisible({ timeout: 15_000 });
  expect(new Set((await faultOf(page)).keys).size).toBe(2);
});

test("a run that could not be cancelled says so", async ({ page }) => {
  await failFetch(page, "/model-runs/[^/]+/cancel$", "POST", true);
  await openRunSlide(page);
  await ready(page);
  await page.getByTestId("start-run-find").click();
  await page.getByTestId("run-stream-cancel").click({ timeout: 20_000 });
  await expect(page.getByText("The run could not be cancelled. Try again.")).toBeVisible();
});

test("a task that could not be asked for is not called missing", async ({ page }) => {
  await failFetch(page, `/review-tasks/${rt14}$`, "GET", true);
  await page.goto(`/tasks/${rt14}/guided?slide=${a1}`);
  await expect(page.getByTestId("issue-server-error")).toBeVisible({ timeout: 40_000 });
  await expect(page.getByTestId("issue-not-found")).toHaveCount(0);
});

test("a later refresh that fails keeps the slide's name and results", async ({ page }) => {
  await failFetch(page, `/projects/${p07}(/slides)?$`, "GET", false);
  await page.addInitScript(() => {
    const now = Date.now.bind(Date);
    const clock = { ahead: 0 };
    Object.assign(window, { clock });
    Date.now = () => now() + clock.ahead;
  });
  await page.goto(`/projects/${p07}/slides/${a1}?as=DH`);
  await ready(page);
  await page.waitForTimeout(1500);
  const title = await page.title();
  const results = page.getByTestId("result-set-regions").first();
  await expect(results).toHaveAttribute("data-regions", /^[1-9]/);
  const drawn = (await results.getAttribute("data-regions")) ?? "";
  await setFault(page, true);
  await page.evaluate(() => {
    (window as unknown as { clock: { ahead: number } }).clock.ahead = 10 * 60_000;
    window.dispatchEvent(new Event("visibilitychange"));
  });
  const kept = await page.evaluate(async (wanted) => {
    const until = performance.now() + 15_000;
    while (performance.now() < until) {
      if (document.title !== wanted) return document.title;
      await new Promise((next) => setTimeout(next, 100));
    }
    return document.title;
  }, title);
  expect((await faultOf(page)).hits).toBeGreaterThan(0);
  expect(kept).toBe(title);
  await expect(results).toHaveAttribute("data-regions", drawn);
});

test("a click on a stage button does not leave its tip on the slide", async ({ page }) => {
  await page.goto(`/projects/${p07}/slides/${a1}?as=DH`);
  const stage = await ready(page);
  await stage.evaluate((node) => {
    const host = node.querySelector('[data-testid="slide-host"]')?.parentElement;
    const button = document.createElement("button");
    button.id = "tip-probe";
    button.title = "First tip";
    button.style.cssText =
      "position:absolute;left:300px;top:300px;width:60px;height:30px;z-index:50";
    host?.append(button);
  });
  const tip = page.getByTestId("stage-tip");
  const probe = page.locator("#tip-probe");
  await probe.click();
  await page.waitForTimeout(150);
  await expect(tip).toHaveCount(0);
  await page.mouse.move(5, 5);
  await probe.hover();
  await expect(tip).toHaveText("First tip");
  await probe.evaluate((node) => {
    node.setAttribute("title", "Second tip");
  });
  await expect(tip).toHaveText("Second tip");
  await expect(probe).toHaveAccessibleName("Second tip");
  await probe.evaluate((node) => node.remove());
  await expect(tip).toHaveCount(0);
});

test("Esc closes the whole slide and keeps the current object", async ({ page }) => {
  await page.goto(`/projects/${p07}/slides/${a1}?task=${rt14}&as=LM&object=T3`);
  await ready(page);
  const panel = page.getByTestId("stage-review-objects");
  await expect(panel).toHaveAttribute("data-current", "T3");
  await page.waitForTimeout(1000);
  await page.keyboard.press("z");
  await expect(page.getByTestId("viewed-peek")).toBeVisible();
  await page.waitForTimeout(500);
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("viewed-peek")).toHaveCount(0);
  await expect(panel).toHaveAttribute("data-current", "T3");
});
