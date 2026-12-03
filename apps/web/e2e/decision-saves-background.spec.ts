import { expect, type Page, test } from "./a11y.ts";

const p07 = "00000000-0000-4000-8003-000000000007";
const rt14 = "00000000-0000-4000-8007-000000000014";
const a1 = "00000000-0000-4000-8005-000000000001";
const cellsSlide = "00000000-0000-4000-8005-000000000008";
const delayMs = 2000;

declare global {
  interface Window {
    decisionPuts: { sent: number; answered: number };
  }
}

test.use({ viewport: { width: 1440, height: 900 } });

async function slowDecisions(page: Page) {
  await page.addInitScript((delay) => {
    const real = window.fetch.bind(window);
    window.decisionPuts = { sent: 0, answered: 0 };
    window.fetch = async (input, init) => {
      const url = input instanceof Request ? input.url : String(input);
      const method = input instanceof Request ? input.method : (init?.method ?? "GET");
      const path = new URL(url, window.location.href).pathname;
      if (method !== "PUT" || !/\/decisions\/[^/]+$/.test(path)) return real(input, init);
      window.decisionPuts.sent += 1;
      await new Promise((resolve) => setTimeout(resolve, delay));
      try {
        if (sessionStorage.getItem("refuse") === "yes") {
          return new Response(
            JSON.stringify({ type: "about:blank", title: "Failed", status: 500, code: "server" }),
            { status: 500, headers: { "content-type": "application/problem+json" } },
          );
        }
        return await real(input, init);
      } finally {
        window.decisionPuts.answered += 1;
      }
    };
  }, delayMs);
}

const answered = (page: Page) => page.evaluate(() => window.decisionPuts.answered);
const refuse = (page: Page, on: boolean) =>
  page.evaluate((value) => sessionStorage.setItem("refuse", value), on ? "yes" : "no");

const ring = (page: Page) => page.getByTestId("decision-ring");
const ringCount = async (page: Page, word: string) => {
  const label = (await ring(page).getAttribute("aria-label")) ?? "";
  return Number(new RegExp(`(\\d+) ${word}`).exec(label)?.[1] ?? Number.NaN);
};
const saveStatus = (page: Page) => page.getByTestId("save-status");

async function openGuided(page: Page) {
  await page.goto(`/projects/${p07}/slides/${a1}?task=${rt14}&mode=guided`);
  const panel = page.getByTestId("stage-review-objects");
  await expect(panel).toHaveAttribute("data-ready", "true", { timeout: 25_000 });
  const start = page.getByRole("button", { name: "Got it, start" });
  if (await start.isVisible()) await start.click();
  await expect(ring(page)).toBeVisible();
  return panel;
}

test("a decision shows at once, moves on and saves in the background", async ({ page }) => {
  await slowDecisions(page);
  const panel = await openGuided(page);
  const first = (await panel.getAttribute("data-current")) ?? "";
  const agreed = await ringCount(page, "agree");

  await page.keyboard.press("k");
  await expect(panel).not.toHaveAttribute("data-current", first);
  await expect(ring(page)).toHaveAttribute("aria-label", new RegExp(`${agreed + 1} agree`));
  await expect(saveStatus(page)).toHaveAttribute("data-word", "saving");
  await panel.getByRole("button", { name: /^Previous/ }).click();
  await expect(panel).toHaveAttribute("data-current", first);
  await expect(panel.getByTestId("stage-review-object")).toHaveAttribute("data-decision", "agree");
  expect(await answered(page)).toBe(0);

  await expect.poll(() => answered(page), { timeout: delayMs * 3 }).toBe(1);
  await expect(saveStatus(page)).toHaveAttribute("data-word", "saved");
  await expect(panel.getByTestId("stage-review-object")).toHaveAttribute("data-decision", "agree");
});

test("a refused decision goes back, says so and saves on Try again", async ({ page }) => {
  await slowDecisions(page);
  const panel = await openGuided(page);
  const first = (await panel.getAttribute("data-current")) ?? "";
  const disagreed = await ringCount(page, "disagree");
  await refuse(page, true);

  await page.keyboard.press("u");
  await expect(panel).not.toHaveAttribute("data-current", first);
  const unsure = await ringCount(page, "not sure");
  expect(await answered(page)).toBe(0);

  const banner = page.getByTestId("decisions-not-saved");
  await expect(banner).toBeVisible({ timeout: delayMs * 3 });
  await expect(banner).toContainText("1 decision was not saved and is back as it was.");
  await expect(saveStatus(page)).toHaveAttribute("data-word", "not-saved");
  await expect(ring(page)).toHaveAttribute("aria-label", new RegExp(`${unsure - 1} not sure`));
  await panel.getByRole("button", { name: /^Previous/ }).click();
  await expect(panel).toHaveAttribute("data-current", first);
  await expect(panel.getByTestId("stage-review-object")).toHaveAttribute("data-decision", "");

  await refuse(page, false);
  await banner.getByRole("button", { name: "Try again" }).click();
  await expect(panel.getByTestId("stage-review-object")).toHaveAttribute(
    "data-decision",
    "unsure",
  );
  await expect(ring(page)).toHaveAttribute("aria-label", new RegExp(`${unsure} not sure`));
  await expect(banner).toHaveCount(0);
  await expect(saveStatus(page)).toHaveAttribute("data-word", "saving");
  await expect(saveStatus(page)).toHaveAttribute("data-word", "saved", { timeout: delayMs * 3 });
  expect(await ringCount(page, "disagree")).toBe(disagreed);
});

test("a cell retype shows at once and a refused one goes back with a retry", async ({ page }) => {
  await slowDecisions(page);
  await page.goto(`/projects/${p07}/slides/${cellsSlide}?task=${rt14}&object=C2`);
  await expect(page.getByTestId("slide-stage")).toHaveAttribute("data-state", "ready", {
    timeout: 20_000,
  });
  const panel = page.getByTestId("stage-review-objects");
  await expect(panel).toHaveAttribute("data-current", "C2");
  const bar = page.getByTestId("cell-type-bar");
  const cellsRow = panel.getByTestId("object-row-cells");
  await expect(bar).toHaveAttribute("data-chosen", "");
  await expect(cellsRow).toContainText("0 of 3 decided");

  await page.keyboard.press("4");
  await expect(bar).not.toHaveAttribute("data-chosen", "");
  await expect(cellsRow).toContainText("1 of 3 decided");
  const typed = (await bar.getAttribute("data-chosen")) ?? "";
  expect(await answered(page)).toBe(0);
  await expect(saveStatus(page)).toHaveAttribute("data-word", "saved", { timeout: delayMs * 3 });

  await refuse(page, true);
  await page.keyboard.press("3");
  await expect(bar).not.toHaveAttribute("data-chosen", typed);
  const retyped = (await bar.getAttribute("data-chosen")) ?? "";
  expect(await answered(page)).toBe(1);

  const banner = page.getByTestId("decisions-not-saved");
  await expect(banner).toBeVisible({ timeout: delayMs * 3 });
  await expect(bar).toHaveAttribute("data-chosen", typed);
  await expect(cellsRow).toContainText("1 of 3 decided");

  await refuse(page, false);
  await banner.getByRole("button", { name: "Try again" }).click();
  await expect(bar).toHaveAttribute("data-chosen", retyped);
  await expect(banner).toHaveCount(0);
  await expect(saveStatus(page)).toHaveAttribute("data-word", "saved", { timeout: delayMs * 3 });
  await expect(bar).toHaveAttribute("data-chosen", retyped);
});
