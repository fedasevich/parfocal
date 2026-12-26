import { expect, type Page, test } from "./a11y.ts";
import { askBlind } from "./blind-task.ts";
import { settledCamera } from "./slide-point.ts";

const p07 = "00000000-0000-4000-8003-000000000007";
const rt14 = "00000000-0000-4000-8007-000000000014";
const rt17 = "00000000-0000-4000-8007-000000000017";
const rt21 = "00000000-0000-4000-8007-000000000021";
const a1 = "00000000-0000-4000-8005-000000000001";
const threeCells = "00000000-0000-4000-8005-000000000008";
const tumor044 = "00000000-0000-4000-8005-000000000005";

test.use({ viewport: { width: 1440, height: 900 } });
test.describe.configure({ timeout: 90_000 });

const panelOf = (page: Page) => page.getByTestId("stage-review-objects");
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });

async function openGuided(page: Page, object: string) {
  await page.goto(`/projects/${p07}/slides/${a1}?task=${rt14}&mode=guided&object=${object}`);
  const panel = panelOf(page);
  await expect(panel).toHaveAttribute("data-ready", "true", { timeout: 30_000 });
  await expect(panel).toHaveAttribute("data-current", object);
  await settledCamera(page);
  return panel;
}

async function movePoint(page: Page) {
  const box = await page.getByTestId("outline-point").first().boundingBox();
  const [x, y] = [(box?.x ?? 0) + 4, (box?.y ?? 0) + 4];
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x - 24, y - 16, { steps: 6 });
  await page.mouse.up();
}

test("a new outline on an open object is not shown as a decision", async ({ page }) => {
  const panel = await openGuided(page, "T5");
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("outline-editor")).toBeVisible();
  await movePoint(page);
  await button(page, "Done").click();
  await expect(page.getByText("New outline saved for T5.")).toBeVisible();
  await expect(
    panel.getByRole("heading", { name: "Do you agree that T5 is tumor?" }),
  ).toBeVisible();
  await expect(panel.getByText("You disagree with the AI on T5")).toHaveCount(0);
  await expect(panel.getByTestId("object-edit-history")).toContainText("new outline");
  await page.keyboard.press("x");
  await expect(panel.getByText("You disagree with the AI on T5")).toBeVisible();
  await expect(panel.getByTestId("object-edit-history")).toContainText("new outline");
});

test("a decision that could not be saved leaves the question open", async ({ page }) => {
  await page.addInitScript(() => {
    const real = window.fetch.bind(window);
    window.fetch = (input, init) => {
      const url = input instanceof Request ? input.url : String(input);
      const method = init?.method ?? (input instanceof Request ? input.method : "GET");
      return method === "PUT" && url.includes("/decisions/")
        ? Promise.reject(new TypeError("Failed to fetch"))
        : real(input, init);
    };
  });
  const panel = await openGuided(page, "T5");
  await page.keyboard.press("x");
  await expect(page.getByRole("button", { name: "Try again" })).toBeVisible({ timeout: 20_000 });
  await expect(
    panel.getByRole("heading", { name: "Do you agree that T5 is tumor?" }),
  ).toBeVisible();
  await expect(panel.getByText("You disagree with the AI on T5")).toHaveCount(0);
});

test("Escape closes the type picker and the merge tool", async ({ page }) => {
  const panel = await openGuided(page, "T5");
  await page.keyboard.press("x");
  await button(page, "Change the type").click();
  await expect(page.getByTestId("review-type-picker")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("review-type-picker")).toHaveCount(0);
  await expect(panel.getByText("You disagree with the AI on T5")).toBeVisible();
  await button(page, "Change the type").click();
  await button(page, "Stroma").click();
  await expect(panel.getByTestId("object-edit-history")).toContainText("Stroma");
  await button(page, "Edit shape").click();
  const bar = page.getByTestId("shape-edit-bar");
  await bar.getByRole("button", { name: "Merge", exact: true }).click();
  await expect(bar).toHaveAttribute("data-tool", "merge");
  await expect(bar.getByRole("button", { name: "Merge regions" })).toBeDisabled();
  await page.keyboard.press("Escape");
  await expect(bar).toHaveCount(0);
});

test("My work keeps the name and progress of a task readable at 1024 pixels", async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.goto("/my-work");
  const card = page.locator("[data-task-card]").first();
  await expect(card).toBeVisible();
  const label = card.getByText("7 of 12 slides", { exact: true }).first();
  await expect(label).toBeVisible();
  expect(await label.evaluate((node) => node.scrollWidth - node.clientWidth)).toBeLessThanOrEqual(
    0,
  );
  expect((await card.boundingBox())?.height ?? 999).toBeLessThan(230);
  const hero = await page.locator('[data-slot="zone-hero"]').boundingBox();
  const start = await page.getByRole("button", { name: /^Continue reviewing/ }).boundingBox();
  expect((start?.x ?? 9999) + (start?.width ?? 0)).toBeLessThan(
    (hero?.x ?? 0) + (hero?.width ?? 0),
  );
});

test("a first read names itself instead of saying there is nothing to decide", async ({ page }) => {
  await page.goto(`/tasks/${rt17}`);
  await expect(page.getByRole("heading", { name: "Read the slide without the AI" })).toBeVisible();
  await expect(page.getByText("Nothing to decide")).toHaveCount(0);
  const modes = page.getByRole("radiogroup", { name: "How to review" });
  await expect(modes.getByRole("radio", { name: "Review", exact: true })).toBeVisible();
});

test("the guided check says when AI objects outside the task are left", async ({ page }) => {
  await page.goto(`/projects/${p07}/slides/${tumor044}?task=${rt21}&tab=objects&as=DH`);
  await expect(page.getByTestId("slide-stage")).toHaveAttribute("data-annotations", "loaded", {
    timeout: 30_000,
  });
  await expect(page.getByTestId("ai-object")).toHaveCount(6);
  await page.keyboard.press("Shift+G");
  const check = page.getByTestId("guided-check");
  for (let left = 5; left > 0; left -= 1) {
    await expect(check).toHaveAttribute("data-left", String(left));
    await page.keyboard.press("d");
  }
  await expect(page.getByTestId("guided-line")).toHaveText(
    "Every AI object this task asks about is checked. 1 more on the slide is not checked.",
  );
});

test("an adjudicator steps with the same keys as a reviewer", async ({ page }) => {
  await page.goto(`/tasks/${rt14}/adjudicate`);
  const previous = page.getByRole("button", { name: /^Previous/ });
  await expect(page.getByRole("heading", { name: "Do you agree that T4 is tumor?" })).toBeVisible({
    timeout: 30_000,
  });
  await expect(previous).toBeDisabled();
  await page.keyboard.press("j");
  await expect(page.getByRole("heading", { name: "Do you agree that T5 is tumor?" })).toBeVisible();
  await page.keyboard.press("Shift+J");
  await expect(page.getByRole("heading", { name: "Do you agree that T4 is tumor?" })).toBeVisible();
});

test("a reviewer who opens the disagreements is told who settles them", async ({ page }) => {
  await page.addInitScript(() => {
    const real = window.fetch.bind(window);
    window.fetch = (input, init) => {
      const url = input instanceof Request ? input.url : String(input);
      if (!url.includes("/disagreement-queue")) return real(input, init);
      const problem = { type: "about:blank", status: 403, code: "disagreements-hidden", title: "" };
      const headers = { "content-type": "application/problem+json" };
      return Promise.resolve(new Response(JSON.stringify(problem), { status: 403, headers }));
    };
  });
  await page.goto(`/tasks/${rt14}/disagreements`);
  await expect(page.getByText("Reviewers do not see the disagreements")).toBeVisible();
  await expect(page.getByRole("button", { name: "Try again" })).toHaveCount(0);
  await page.getByRole("button", { name: "Back to My work" }).click();
  await expect(page).toHaveURL(/\/my-work/);
});

test("a task that hides the AI's class shows it nowhere in Review", async ({ page }) => {
  await askBlind(page);
  await page.goto(`/projects/${p07}/slides/${a1}?task=${rt14}&mode=review&object=T5`);
  await expect(panelOf(page)).toHaveAttribute("data-ready", "true", { timeout: 30_000 });
  await expect(page.getByText("What is T5?")).toBeVisible();
  const row = page.locator('[data-testid="object-row"][data-object="T1"]');
  await expect(row).toContainText("Region");
  await expect(row).not.toContainText(/tumor|0\.97/i);
  await expect(page.getByTestId("stage-inspector")).not.toContainText("Tumor regions");
  await page.getByTestId("stage-inspector").getByRole("tab", { name: "Display" }).click();
  await expect(page.getByRole("radiogroup", { name: "Color by" })).toBeVisible();
  await expect(page.getByRole("group", { name: "Show or hide a class" })).toHaveCount(0);
  await page.goto(`/projects/${p07}/slides/${threeCells}?task=${rt14}&mode=review&object=C2`);
  await expect(panelOf(page)).toHaveAttribute("data-current", "C2", { timeout: 30_000 });
  await expect
    .poll(async () => {
      const drawn = page.getByTestId("review-object-outlines");
      const colours = JSON.parse((await drawn.getAttribute("data-colours")) ?? "{}") as object;
      const kinds = new Set(Object.values(colours).map((colour) => JSON.stringify(colour)));
      return [Object.keys(colours).length, kinds.size];
    })
    .toEqual([3, 1]);
});

test("the disagreement queue keeps names and filters inside their boxes at 1024 pixels", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.goto(`/tasks/${rt14}/disagreements`);
  const rows = page.locator('[data-slot="queue-row"]');
  await expect(rows.first()).toBeVisible({ timeout: 30_000 });
  const spill = await rows.evaluateAll((found) =>
    found.flatMap((row) => {
      const cell = row.querySelector("[data-phi]")?.closest("td")?.getBoundingClientRect();
      const name = row.querySelector("[data-phi]")?.getBoundingClientRect();
      if (cell === undefined || name === undefined) return ["no name"];
      return name.right > cell.right + 1 || name.bottom > cell.bottom || name.width < 14
        ? [row.textContent]
        : [];
    }),
  );
  expect(spill).toEqual([]);
  const filters = page.getByRole("radiogroup", { name: "Show", exact: true });
  expect(await filters.evaluate((node) => node.scrollWidth - node.clientWidth)).toBeLessThanOrEqual(
    0,
  );
});
