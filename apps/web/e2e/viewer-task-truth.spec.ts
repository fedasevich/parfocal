import { expect, type Page, test } from "./a11y.ts";

const p07 = "00000000-0000-4000-8003-000000000007";
const p09 = "00000000-0000-4000-8003-000000000009";
const a1 = "00000000-0000-4000-8005-000000000001";
const tumor044 = "00000000-0000-4000-8005-000000000005";
const lymphNode = "00000000-0000-4000-8005-000000000013";
const rt14 = "00000000-0000-4000-8007-000000000014";
const annotateTask = "00000000-0000-4000-8007-000000000021";

test.use({ viewport: { width: 1440, height: 900 } });

async function ready(page: Page) {
  const stage = page.getByTestId("slide-stage");
  await expect(stage).toHaveAttribute("data-state", "ready", { timeout: 20_000 });
  return stage;
}

async function readyToSubmit(page: Page) {
  await page.goto(`/projects/${p07}/slides/${a1}?task=${rt14}&mode=guided`);
  const panel = page.getByTestId("stage-review-objects");
  await expect(panel).toHaveAttribute("data-ready", "true", { timeout: 25_000 });
  await page.getByRole("button", { name: "Got it, start" }).click();
  const bar = page.getByTestId("live-top-bar");
  await expect(bar.getByRole("button", { name: "Open report" })).toHaveCount(0);
  const submit = bar.getByTestId("top-submit");
  await expect(submit).toBeDisabled();
  for (let step = 0; step < 60; step += 1) {
    if (await page.getByTestId("guided-ready-card").isVisible()) break;
    const at = (await panel.getAttribute("data-current")) ?? "";
    await page.keyboard.press("k");
    await expect
      .poll(async () => {
        const done = await page.getByTestId("guided-ready-card").isVisible();
        return done ? "done" : panel.getAttribute("data-current");
      })
      .not.toBe(at);
  }
  await expect(submit).toBeEnabled({ timeout: 15_000 });
  return submit;
}

async function holdAnswers(page: Page, method: string, ending: string, status: number) {
  await page.addInitScript(
    (rule) => {
      const original = window.fetch.bind(window);
      let release = () => {};
      const released = new Promise<void>((resolve) => {
        release = resolve;
      });
      const held = { count: 0, release: () => release() };
      Object.assign(window, { heldAnswers: held });
      window.fetch = async (input, init) => {
        const url = input instanceof Request ? input.url : String(input);
        const used = init?.method ?? (input instanceof Request ? input.method : "GET");
        if (used !== rule.method || !new RegExp(rule.ending).test(url))
          return original(input, init);
        held.count += 1;
        await released;
        if (rule.status === 0) return original(input, init);
        return new Response(JSON.stringify({ title: "Down", status: rule.status }), {
          status: rule.status,
          headers: { "content-type": "application/problem+json" },
        });
      };
    },
    { method, ending, status },
  );
  type Held = { heldAnswers: { count: number; release: () => void } };
  return {
    count: () => page.evaluate(() => (window as unknown as Held).heldAnswers.count),
    release: () => page.evaluate(() => (window as unknown as Held).heldAnswers.release()),
  };
}

test("a slow task answer shows that the slide is opening, not an empty page", async ({ page }) => {
  const held = await holdAnswers(page, "GET", `/review-tasks/${rt14}$`, 0);
  await page.goto(`/projects/${p07}/slides/${a1}?task=${rt14}&mode=guided`);
  await expect.poll(held.count).toBeGreaterThan(0);
  await expect(page.getByText("Opening the slide")).toBeVisible();
  await held.release();
  await ready(page);
});

test("a submit that fails after the reader moved on says so and leaves the next slide free", async ({
  page,
}) => {
  test.setTimeout(120_000);
  const held = await holdAnswers(page, "POST", `/slides/${a1}/submit`, 503);
  const submit = await readyToSubmit(page);
  await submit.click();
  await page.getByTestId("submit-dialog").getByTestId("dialog-submit").click();
  await expect.poll(held.count).toBe(1);
  await page.evaluate((path) => {
    window.history.pushState(null, "", path);
    window.dispatchEvent(new PopStateEvent("popstate"));
  }, `/projects/${p07}/slides/${tumor044}?task=${rt14}&mode=guided`);
  await expect(page.getByTestId("submit-dialog")).toHaveCount(0);
  await ready(page);
  await expect(submit).toHaveText("Submit");
  await held.release();
  await expect(page.getByText("The slide you left was not submitted.")).toBeVisible();
});

test("a reviewed slide submits from the top bar", async ({ page }) => {
  test.setTimeout(90_000);
  const submit = await readyToSubmit(page);
  await submit.click();
  const confirmDialog = page.getByTestId("submit-dialog");
  await expect(confirmDialog).toBeVisible();
  await confirmDialog.getByTestId("dialog-submit").click();
  await expect(page.getByRole("dialog", { name: /submitted/ })).toBeVisible();
});

test("cells mode opens read only for a person not assigned to the cell task", async ({ page }) => {
  await page.goto(`/projects/${p07}/slides/${a1}?task=${rt14}&mode=cells&as=DH`);
  const stage = await ready(page);
  await expect(stage).toHaveAttribute("data-access", "read-only", { timeout: 15_000 });
  await expect(page.getByTestId("stage-cells-grid")).toBeVisible({ timeout: 15_000 });
  await expect(page).toHaveURL(/mode=cells/);
  await expect(page.getByTestId("mode-fallback")).toHaveCount(0);
});

test("an annotate task never started shows no signed off lock to someone not assigned", async ({
  page,
}) => {
  await page.goto(
    `/projects/${p07}/slides/${tumor044}?task=${annotateTask}&tab=objects&issue=unassigned`,
  );
  const stage = await ready(page);
  await expect(stage).toHaveAttribute("data-access", "read-only", { timeout: 15_000 });
  await expect(page.getByTestId("read-only-notice")).toBeVisible();
  await expect(page.locator('[data-slot="sign-off-card"]')).toHaveCount(0);
  await expect(page.getByText("is locked. Later changes go to the change log.")).toHaveCount(0);
});

test("a slide outside the task says so and offers the task or the slide alone", async ({
  page,
}) => {
  await page.goto(`/projects/${p09}/slides/${lymphNode}?task=${rt14}&mode=guided`);
  const notice = page.getByTestId("issue-slide-outside-task");
  await expect(notice).toContainText("This slide is not part of the task", { timeout: 15_000 });
  await expect(page.getByText("Loading the review")).toHaveCount(0);
  await notice.getByRole("button", { name: "Open the slide alone" }).click();
  await expect(page).toHaveURL(new RegExp(`/projects/${p09}/slides/${lymphNode}$`));
  await page.goto(`/projects/${p09}/slides/${lymphNode}?task=${rt14}`);
  await page
    .getByTestId("issue-slide-outside-task")
    .getByRole("button", { name: "Open the task" })
    .click();
  await expect(page).toHaveURL(new RegExp(`/projects/${p07}/slides/[0-9a-f-]+\\?task=${rt14}`));
  await ready(page);
});

test("the queue header counts only the objects still waiting for a decision", async ({ page }) => {
  await page.goto(`/tasks/${rt14}/disagreements`);
  const header = page.getByText(/objects need a decision out of/);
  await expect(header).toBeVisible({ timeout: 15_000 });
  const numbers = async () => {
    const text = (await header.textContent()) ?? "";
    const match = /(\d+) objects need a decision out of \d+ · (\d+) resolved/.exec(text);
    return match ? { open: Number(match[1]), resolved: Number(match[2]) } : null;
  };
  const before = await numbers();
  expect(before).not.toBeNull();
  await page.keyboard.press("k");
  await expect
    .poll(numbers)
    .toEqual({ open: (before?.open ?? 0) - 1, resolved: (before?.resolved ?? 0) + 1 });
});

test("a finished adjudication leaves To review and the count", async ({ page }) => {
  await page.goto("/my-work?as=AK");
  const tasks = page.getByRole("list", { name: "Your tasks" });
  await expect(tasks).toContainText("Decide 3 objects on RT-14", { timeout: 15_000 });
  await expect(tasks).not.toContainText("All decided");
  await expect(tasks).not.toContainText("on RT-09");
});
