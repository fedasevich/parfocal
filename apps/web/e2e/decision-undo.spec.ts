import { expect, type Locator, type Page, test } from "./a11y.ts";
import { askBlind } from "./blind-task.ts";
import { keepDecisions } from "./keep-decisions.ts";

const p07 = "00000000-0000-4000-8003-000000000007";
const rt14 = "00000000-0000-4000-8007-000000000014";
const a1 = "00000000-0000-4000-8005-000000000001";
const cellsSlide = "00000000-0000-4000-8005-000000000008";

test.use({ viewport: { width: 1280, height: 800 } });
test.describe.configure({ timeout: 90_000 });

type Write = { method: string; object: string; body: Record<string, unknown> | null };

const panel = (page: Page) => page.getByTestId("stage-review-objects");
const row = (page: Page, object: string) =>
  panel(page).locator("[data-list-item]").filter({ hasText: object }).first();
const toast = (page: Page) => page.locator('[data-slot="undo-toast-host"] [data-slot="toast"]');
const undoOf = (page: Page, message: string) =>
  toast(page).filter({ hasText: message }).getByRole("button", { name: "Undo" });

async function gateWrites(page: Page) {
  await page.addInitScript(() => {
    const real = window.fetch.bind(window);
    window.fetch = async (input, init) => {
      const url = input instanceof Request ? input.url : String(input);
      const method = (
        init?.method ?? (input instanceof Request ? input.method : "GET")
      ).toUpperCase();
      const path = new URL(url, location.href).pathname;
      if (method === "GET" || !/\/decisions(\/|$)/.test(path)) return real(input, init);
      const raw = input instanceof Request ? await input.clone().text() : init?.body;
      const body: unknown = typeof raw === "string" && raw !== "" ? JSON.parse(raw) : null;
      const log = JSON.parse(sessionStorage.getItem("e2e.writes") ?? "[]") as unknown[];
      log.push({ method, object: path.split("/").at(-1), body });
      sessionStorage.setItem("e2e.writes", JSON.stringify(log));
      while (sessionStorage.getItem("e2e.hold") === "yes") {
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
      if (sessionStorage.getItem("e2e.refuse") === "yes") {
        return new Response(
          JSON.stringify({ type: "about:blank", title: "Failed", status: 500, code: "server" }),
          { status: 500, headers: { "content-type": "application/problem+json" } },
        );
      }
      return real(input, init);
    };
  });
  await keepDecisions(page);
}

const flag = (page: Page, name: "hold" | "refuse", on: boolean) =>
  page.evaluate(([key, value]) => sessionStorage.setItem(key, value), [
    `e2e.${name}`,
    on ? "yes" : "no",
  ] as const);

const writes = (page: Page) =>
  page.evaluate(() => JSON.parse(sessionStorage.getItem("e2e.writes") ?? "[]") as Write[]);

const sent = async (page: Page) =>
  (await writes(page)).map((write) => `${write.method} ${write.object}`);

const earlier = {
  object: "T5",
  kind: "region",
  number: 5,
  style: "agree",
  answer: "disagree",
  answer_class_id: null,
  value: "disagree",
  reasons: ["boundary_off", "artefact"],
  reason_class_id: null,
  note: "Folded at the lower edge",
  updated_at: "2026-10-15T10:52:00+02:00",
};

async function withEarlier(page: Page) {
  await page.addInitScript((decision) => {
    const store = "e2e.kept-decisions";
    if (sessionStorage.getItem(store) === null) {
      sessionStorage.setItem(store, JSON.stringify({ [decision.object]: decision }));
    }
  }, earlier);
}

async function open(page: Page, mode: "review" | "guided", object?: string) {
  const at = object === undefined ? "" : `&object=${object}`;
  await page.goto(`/projects/${p07}/slides/${a1}?task=${rt14}&mode=${mode}${at}`);
  await expect(panel(page)).toHaveAttribute("data-ready", "true", { timeout: 25_000 });
  await expect(page.getByTestId("decision-ring")).toHaveAttribute("aria-label", /disagree/);
}

async function select(page: Page, object: string) {
  await row(page, object).click();
  await expect(panel(page)).toHaveAttribute("data-current", object);
}

async function reopenInReview(page: Page) {
  await expect(page.getByTestId("save-status")).toHaveAttribute("data-word", "saved");
  await open(page, "review");
}

test("Review: the notice names a first decision and Undo opens the object again", async ({
  page,
}) => {
  await gateWrites(page);
  await open(page, "review");
  await select(page, "T5");
  const focused = await page.evaluateHandle(() => document.activeElement);
  await page.keyboard.press("x");
  await expect(row(page, "T5")).toContainText("disagree");
  await expect(toast(page)).toHaveText(/^T5: disagree\s*Undo$/);
  await expect(toast(page)).toHaveAttribute("role", "status");
  expect(await focused.evaluate((element) => element === document.activeElement)).toBe(true);
  await undoOf(page, "T5: disagree").click();
  await expect(row(page, "T5")).toContainText("open");
  await expect(toast(page)).toHaveText("The decision on T5 is undone");
  await expect(panel(page)).toHaveAttribute("data-current", "T5");
  await expect.poll(() => sent(page)).toEqual(["PUT T5", "DELETE T5"]);
  await reopenInReview(page);
  await expect(row(page, "T5")).toContainText("open");
});

test("Review: undo of a changed decision brings back its reasons and note", async ({ page }) => {
  await gateWrites(page);
  await withEarlier(page);
  await open(page, "review");
  await select(page, "T5");
  await expect(row(page, "T5")).toContainText("disagree");
  await page.keyboard.press("u");
  await expect(row(page, "T5")).toContainText("not sure");
  await select(page, "T4");
  await page.keyboard.press("ControlOrMeta+z");
  await expect(row(page, "T5")).toContainText("disagree");
  await expect(panel(page)).toHaveAttribute("data-current", "T5");
  await expect.poll(() => sent(page)).toEqual(["PUT T5", "PUT T5"]);
  expect((await writes(page)).at(-1)?.body).toMatchObject({
    value: "disagree",
    reasons: ["boundary_off", "artefact"],
    note: "Folded at the lower edge",
  });
  await reopenInReview(page);
  await expect(row(page, "T5")).toContainText("disagree");
});

test("Guided: undo goes back to the object it moved on from", async ({ page }) => {
  await gateWrites(page);
  await open(page, "guided", "T5");
  await expect(panel(page)).toHaveAttribute("data-current", "T5");
  await page.keyboard.press("k");
  await expect(panel(page)).not.toHaveAttribute("data-current", "T5");
  await undoOf(page, "T5: agree").click();
  await expect(panel(page)).toHaveAttribute("data-current", "T5");
  await expect(page.getByTestId("decision-row")).toHaveCount(0);
  await expect.poll(() => sent(page)).toEqual(["PUT T5", "DELETE T5"]);
  await reopenInReview(page);
  await expect(row(page, "T5")).toContainText("open");
});

test("Guided: the keys undo a changed decision", async ({ page }) => {
  await gateWrites(page);
  await withEarlier(page);
  await open(page, "guided", "T5");
  await expect(page.getByTestId("decision-row")).toHaveAttribute("data-decision", "disagree");
  await page.keyboard.press("u");
  await expect(panel(page)).not.toHaveAttribute("data-current", "T5");
  await page.keyboard.press("ControlOrMeta+z");
  await expect(panel(page)).toHaveAttribute("data-current", "T5");
  await expect(page.getByTestId("decision-row")).toHaveAttribute("data-decision", "disagree");
  await reopenInReview(page);
  await expect(row(page, "T5")).toContainText("disagree");
});

for (const mode of ["review", "guided"] as const) {
  test(`${mode}: undo while the decision is still being saved ends open`, async ({ page }) => {
    await gateWrites(page);
    await open(page, mode, "T5");
    await expect(panel(page)).toHaveAttribute("data-current", "T5");
    await flag(page, "hold", true);
    await page.keyboard.press("k");
    await expect.poll(() => sent(page)).toEqual(["PUT T5"]);
    await page.keyboard.press("ControlOrMeta+z");
    await expect(toast(page)).toHaveText("The decision on T5 is undone");
    await expect(panel(page)).toHaveAttribute("data-current", "T5");
    expect(await sent(page)).toEqual(["PUT T5"]);
    await flag(page, "hold", false);
    await expect.poll(() => sent(page)).toEqual(["PUT T5", "DELETE T5"]);
    await reopenInReview(page);
    await expect(row(page, "T5")).toContainText("open");
  });
}

test("undo after a failed save leaves nothing to send again", async ({ page }) => {
  await gateWrites(page);
  await open(page, "guided", "T5");
  await expect(panel(page)).toHaveAttribute("data-current", "T5");
  await flag(page, "refuse", true);
  await page.keyboard.press("k");
  const banner = page.getByTestId("decisions-not-saved");
  await expect(banner).toBeVisible();
  await flag(page, "refuse", false);
  await page.keyboard.press("ControlOrMeta+z");
  await expect(panel(page)).toHaveAttribute("data-current", "T5");
  await expect(banner).toHaveCount(0);
  await reopenInReview(page);
  await expect(row(page, "T5")).toContainText("open");
});

test("the keys take several decisions back one after another, newest first", async ({ page }) => {
  await gateWrites(page);
  await withEarlier(page);
  await open(page, "review");
  await select(page, "T5");
  await page.keyboard.press("k");
  await expect(toast(page)).toContainText("T5: agree");
  await page.keyboard.press("u");
  await expect(toast(page)).toHaveCount(1);
  await expect(toast(page)).toContainText("T5: not sure");
  await page.keyboard.press("ControlOrMeta+z");
  await expect(row(page, "T5")).toContainText("agree");
  await expect(row(page, "T5")).not.toContainText("disagree");
  await page.keyboard.press("ControlOrMeta+z");
  await expect(row(page, "T5")).toContainText("disagree");
  await expect.poll(async () => (await sent(page)).length).toBe(4);
  await page.keyboard.press("ControlOrMeta+z");
  await reopenInReview(page);
  await expect(row(page, "T5")).toContainText("disagree");
  expect(await sent(page)).toHaveLength(4);
});

test("the keys undo a ruler drawn after a decision before the decision", async ({ page }) => {
  await gateWrites(page);
  await open(page, "review");
  await select(page, "T5");
  await page.keyboard.press("x");
  await expect(row(page, "T5")).toContainText("disagree");
  const ruler = panel(page).locator("[data-list-item]").filter({ hasText: "M1" });
  await expect(ruler).toHaveCount(0);
  const box = await page.getByTestId("slide-stage").boundingBox();
  if (box === null) throw new Error("the stage has no box");
  await page.keyboard.press("l");
  await expect(page.getByTestId("slide-stage")).toHaveAttribute("data-tool", /ruler|line/);
  await page.mouse.move(box.x + 250, box.y + 250);
  await page.mouse.down();
  await page.mouse.move(box.x + 400, box.y + 250, { steps: 4 });
  await page.mouse.up();
  await expect(ruler).toHaveCount(1);
  await page.keyboard.press("ControlOrMeta+z");
  await expect(ruler).toHaveCount(0);
  await expect(row(page, "T5")).toContainText("disagree");
  await page.keyboard.press("ControlOrMeta+z");
  await expect(row(page, "T5")).toContainText("open");
  await page.keyboard.press("v");
  await expect(page.getByTestId("slide-stage")).toHaveAttribute("data-tool", "select");
});

test("in a blind task the notice says only what the person picked", async ({ page }) => {
  await askBlind(page);
  await page.goto(`/projects/${p07}/slides/${a1}?task=${rt14}&mode=guided&object=T5`);
  await expect(panel(page)).toHaveAttribute("data-ready", "true", { timeout: 25_000 });
  await expect(panel(page)).toHaveAttribute("data-current", "T5");
  await page.keyboard.press("2");
  await expect(toast(page)).toHaveText(/^T5: Stroma\s*Undo$/);
});

test("the notice covers neither the review panel nor the object", async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 700 });
  await open(page, "guided", "T5");
  await expect(panel(page)).toHaveAttribute("data-current", "T5");
  await page.keyboard.press("x");
  await expect(toast(page)).toContainText("T5: disagree");
  const boxOf = async (target: Locator) => {
    const box = await target.boundingBox();
    if (box === null) throw new Error("no box");
    return box;
  };
  const notice = await boxOf(toast(page));
  const inspector = await boxOf(page.getByTestId("stage-inspector"));
  const stage = await boxOf(page.getByTestId("slide-stage"));
  expect(notice.x + notice.width).toBeLessThan(inspector.x);
  expect(notice.y).toBeGreaterThan(stage.y + stage.height * 0.85);
});

test("cells: a typed cell and the rest agreed at once can both be undone", async ({ page }) => {
  await gateWrites(page);
  await page.goto(`/projects/${p07}/slides/${cellsSlide}?task=${rt14}&mode=cells`);
  await expect(panel(page)).toHaveAttribute("data-ready", "true", { timeout: 25_000 });
  const grid = page.getByTestId("stage-cells-grid");
  const cells = panel(page).getByTestId("object-row-cells");
  await grid.getByRole("button", { name: /^C2 / }).click();
  await expect(panel(page)).toHaveAttribute("data-current", "C2");
  await page.keyboard.press("2");
  await expect(cells).toContainText("1 of 3 decided");
  await expect(panel(page)).not.toHaveAttribute("data-current", "C2");
  await undoOf(page, "C2: Stroma").click();
  await expect(cells).toContainText("0 of 3 decided");
  await expect(panel(page)).toHaveAttribute("data-current", "C2");
  await grid.getByRole("button", { name: /Agree with the rest/ }).click();
  await grid.getByRole("button", { name: /Agree with 3/ }).click();
  await expect(cells).toContainText("3 of 3 decided");
  await undoOf(page, "3 cells marked agree").click();
  await expect(cells).toContainText("0 of 3 decided");
  await expect(toast(page)).toHaveText("3 decisions are undone");
  await expect.poll(async () => (await sent(page)).at(-1)).toBe("POST batch-clear");
});

test("on a submitted slide neither the notice nor the keys undo", async ({ page }) => {
  await page.addInitScript(() => {
    const real = window.fetch.bind(window);
    window.fetch = async (input, init) => {
      const response = await real(input, init);
      const url = input instanceof Request ? input.url : String(input);
      const method = init?.method ?? (input instanceof Request ? input.method : "GET");
      const path = new URL(url, location.href).pathname;
      if (method.toUpperCase() !== "GET" || !path.endsWith("/opinion")) return response;
      const opinion = (await response.clone().json()) as object;
      return new Response(JSON.stringify({ ...opinion, draft: false }), {
        status: response.status,
        headers: response.headers,
      });
    };
  });
  await gateWrites(page);
  await open(page, "review");
  await select(page, "T5");
  await page.keyboard.press("x");
  await expect(row(page, "T5")).toContainText("disagree");
  await page.keyboard.press("ControlOrMeta+z");
  await page.keyboard.press("u");
  await expect.poll(() => sent(page)).toEqual(["PUT T5", "PUT T5"]);
  await expect(toast(page)).toHaveCount(0);
});
