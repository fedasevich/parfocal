import { expect, type Page, test } from "./a11y.ts";

const p07 = "00000000-0000-4000-8003-000000000007";
const annotateTask = "00000000-0000-4000-8007-000000000021";
const withResults = "00000000-0000-4000-8005-000000000005";
const tumor = "00000000-0000-4000-8021-000000000001";
const mitosis = "00000000-0000-4000-8021-000000000003";

type Gate = { pause: () => void; refuse: number; sent: string[]; go: () => void };

type Gated = { gate: Gate };

test.use({ viewport: { width: 1440, height: 900 } });
test.setTimeout(90_000);

const cell = (page: Page, object: string) =>
  page.locator(`[data-testid="ai-object"][data-object="${object}"]`);

const row = (page: Page, object: string) =>
  page.getByTestId("task-object").filter({ hasText: new RegExp(`^${object}(?!\\d)`) });

async function openTaskSlide(page: Page) {
  await page.addInitScript(() => {
    const original = window.fetch.bind(window);
    let open = () => {};
    let opened = Promise.resolve();
    const gate = {
      paused: false,
      pause: () => {
        gate.paused = true;
        opened = new Promise<void>((resolve) => {
          open = resolve;
        });
      },
      refuse: 0,
      sent: [] as string[],
      go: () => {
        gate.paused = false;
        open();
      },
    };
    Object.assign(window, { gate });
    window.fetch = async (input, init) => {
      const url = typeof input === "string" ? input : input instanceof Request ? input.url : "";
      const method = init?.method ?? (input instanceof Request ? input.method : "GET");
      const path = new URL(url, location.href).pathname;
      const last = path.split("/").at(-1) ?? "";
      const writes = ["ai-changes", "confirm", "check", "sign-off", "objects"].includes(last);
      if (method !== "POST" || !writes || !path.includes("/slides/")) return original(input, init);
      gate.sent.push(last);
      const refused = gate.refuse > 0;
      if (refused) gate.refuse -= 1;
      if (gate.paused) await opened;
      if (!refused) return original(input, init);
      return new Response(JSON.stringify({ title: "Not now", status: 503 }), {
        status: 503,
        headers: { "Content-Type": "application/problem+json" },
      });
    };
  });
  await page.goto(`/projects/${p07}/slides/${withResults}?task=${annotateTask}&as=DH`);
  const stage = page.getByTestId("slide-stage");
  await expect(stage).toHaveAttribute("data-state", "ready", { timeout: 40_000 });
  await expect(stage).toHaveAttribute("data-annotations", "loaded");
  await expect(page.getByTestId("ai-object")).toHaveCount(6);
  await page.keyboard.press("v");
}

const pause = (page: Page, refuse = 0) =>
  page.evaluate((count) => {
    const { gate } = window as unknown as Gated;
    gate.pause();
    gate.refuse = count;
  }, refuse);

const letGo = (page: Page) => page.evaluate(() => (window as unknown as Gated).gate.go());

const sent = (page: Page) => page.evaluate(() => (window as unknown as Gated).gate.sent);

const panel = (page: Page) => page.getByTestId("annotate-task-panel");

const notDone = "Your last change was not saved, so this step was not done.";

test("a slide is not checked when the last confirmation was not saved", async ({ page }) => {
  await openTaskSlide(page);
  await row(page, "C1").click();
  await pause(page, 1);
  await page.keyboard.press("d");
  await expect.poll(() => sent(page)).toEqual(["confirm"]);
  await page.getByTestId("mark-slide-checked").click();
  await letGo(page);
  await expect(panel(page)).toContainText(notDone);
  await expect(cell(page, "C1")).toHaveAttribute("data-check", "unchecked");
  expect(await sent(page)).toEqual(["confirm"]);
  await expect(panel(page)).toHaveAttribute("data-step", "open");
  await page.getByTestId("mark-slide-checked").click();
  await expect(panel(page)).toHaveAttribute("data-step", "checked");
});

test("an edit made while the check waits is saved before the slide is checked", async ({
  page,
}) => {
  await openTaskSlide(page);
  await row(page, "C1").click();
  await pause(page);
  await page.keyboard.press("2");
  await expect.poll(() => sent(page)).toEqual(["ai-changes"]);
  await page.getByTestId("mark-slide-checked").click();
  await row(page, "C2").click();
  await page.keyboard.press("3");
  await expect(cell(page, "C2")).toHaveAttribute("data-class", mitosis);
  await letGo(page);
  await expect(panel(page)).toHaveAttribute("data-step", "checked");
  expect(await sent(page)).toEqual(["ai-changes", "ai-changes", "check"]);
});

test("a shape drawn right before the check is saved before the slide is checked", async ({
  page,
}) => {
  await openTaskSlide(page);
  await page.keyboard.press("m");
  await page.keyboard.press("3");
  const stage = await page.getByTestId("slide-stage").boundingBox();
  if (stage === null) throw new Error("The slide is not on screen");
  await pause(page);
  await page.mouse.click(stage.x + stage.width / 2, stage.y + stage.height * 0.75);
  await page.getByTestId("mark-slide-checked").click();
  await expect.poll(() => sent(page)).not.toEqual([]);
  await letGo(page);
  await expect(panel(page)).toHaveAttribute("data-step", "checked");
  expect(await sent(page)).toEqual(["objects", "check"]);
});

test("undo of a split that was saved takes the new part out of the list", async ({ page }) => {
  await openTaskSlide(page);
  await row(page, "C1").click();
  await page.keyboard.press("j");
  await page.keyboard.press("Shift+j");
  await expect(cell(page, "C1")).toHaveAttribute("data-selected", "true");
  let last = await cell(page, "C1").boundingBox();
  await expect(async () => {
    const now = await cell(page, "C1").boundingBox();
    const still = now !== null && last !== null && Math.abs(now.x - last.x) < 0.5;
    last = now;
    expect(still).toBe(true);
  }).toPass({ intervals: [200] });
  if (last === null) throw new Error("The cell is not on screen");
  const box: { x: number; y: number; width: number; height: number } = last;
  const middle = box.x + box.width / 2;
  await page.getByTestId("split-merge").getByRole("button", { name: "Split", exact: true }).click();
  await expect(page.locator('[data-testid="brush-layer"][data-cut="true"]')).toBeVisible();
  await page.mouse.move(middle, box.y - 20);
  await page.mouse.down();
  await page.mouse.move(middle, box.y + box.height + 20, { steps: 16 });
  await page.mouse.up();
  await expect(page.getByTestId("task-object")).toHaveCount(7);
  await page.keyboard.press("ControlOrMeta+z");
  await expect(page.getByTestId("ai-notice")).toContainText("Undid split");
  await expect(page.getByTestId("task-object")).toHaveCount(6);
});

test("undo after a refused retype goes back to the class that was saved", async ({ page }) => {
  await openTaskSlide(page);
  await row(page, "C1").click();
  await expect(cell(page, "C1")).toHaveAttribute("data-class", tumor);
  await pause(page, 1);
  await page.keyboard.press("2");
  await expect.poll(() => sent(page)).toEqual(["ai-changes"]);
  await page.keyboard.press("3");
  await letGo(page);
  await expect(row(page, "C1")).toHaveAttribute("data-origin", "ai-edited");
  await expect(cell(page, "C1")).toHaveAttribute("data-class", mitosis);
  await page.keyboard.press("ControlOrMeta+z");
  await expect(cell(page, "C1")).toHaveAttribute("data-class", tumor);
});

test("undo of a change that is then refused leaves the untouched cell alone", async ({ page }) => {
  await openTaskSlide(page);
  await row(page, "C1").click();
  await pause(page, 1);
  await page.keyboard.press("2");
  await expect.poll(() => sent(page)).toEqual(["ai-changes"]);
  await page.keyboard.press("ControlOrMeta+z");
  await letGo(page);
  await expect(cell(page, "C1")).toHaveAttribute("data-class", tumor);
  await page.getByTestId("mark-slide-checked").click();
  await expect(panel(page)).toHaveAttribute("data-step", "checked");
  expect(await sent(page)).toEqual(["ai-changes", "check"]);
  await expect(cell(page, "C1")).toHaveAttribute("data-check", "unchecked");
});

test("D pressed twice quickly in the guided check confirms two cells", async ({ page }) => {
  await openTaskSlide(page);
  await page.keyboard.press("Shift+g");
  const guided = page.getByTestId("guided-check");
  await expect(guided).toHaveAttribute("data-left", /[1-9]/);
  const left = Number(await guided.getAttribute("data-left"));
  await pause(page);
  await page.keyboard.press("d");
  await expect.poll(() => sent(page)).toEqual(["confirm"]);
  await page.keyboard.press("d");
  await letGo(page);
  await expect(page.locator('[data-testid="ai-object"][data-check="confirmed"]')).toHaveCount(2);
  await expect(guided).toHaveAttribute("data-left", `${left - 2}`);
});

test("D right after a retype does not confirm the cell that is being retyped", async ({ page }) => {
  await openTaskSlide(page);
  await row(page, "C1").click();
  await pause(page);
  await page.keyboard.press("2");
  await expect.poll(() => sent(page)).toEqual(["ai-changes"]);
  await expect(panel(page).getByRole("button", { name: /^Confirm C1/ })).toBeDisabled();
  await page.keyboard.press("d");
  await letGo(page);
  await expect(row(page, "C1")).toHaveAttribute("data-origin", "ai-edited");
  await page.getByTestId("mark-slide-checked").click();
  await expect(panel(page)).toHaveAttribute("data-step", "checked");
  expect(await sent(page)).toEqual(["ai-changes", "check"]);
});
