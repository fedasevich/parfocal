import { expect, type Page, test } from "./a11y.ts";
import { armPressTiming, pressTimingResult } from "./press-timing.ts";

const rt14 = "00000000-0000-4000-8007-000000000014";
const base = `/tasks/${rt14}`;
const delayMs = 2000;
const latency = Number(process.env["PARFOCAL_PRESS_LATENCY"] ?? 0);

declare global {
  interface Window {
    savePuts: { sent: number; answered: number };
  }
}

test.use({ viewport: { width: 1440, height: 900 } });

async function slowWrites(page: Page, delay: number) {
  await page.addInitScript((wait) => {
    const real = window.fetch.bind(window);
    window.savePuts = { sent: 0, answered: 0 };
    window.fetch = async (input, init) => {
      const url = input instanceof Request ? input.url : String(input);
      const method = input instanceof Request ? input.method : (init?.method ?? "GET");
      const path = new URL(url, window.location.href).pathname;
      const watched = /\/(disagreement-queue|adjudication)\/[^/]+\/[^/]+/.test(path);
      if (method === "GET" || !watched) return real(input, init);
      window.savePuts.sent += 1;
      await new Promise((resolve) => setTimeout(resolve, wait));
      try {
        if (sessionStorage.getItem("refuse") === "yes") {
          return new Response(
            JSON.stringify({ type: "about:blank", title: "Failed", status: 500, code: "server" }),
            { status: 500, headers: { "content-type": "application/problem+json" } },
          );
        }
        return await real(input, init);
      } finally {
        window.savePuts.answered += 1;
      }
    };
  }, delay);
}

const answered = (page: Page) => page.evaluate(() => window.savePuts.answered);
const refuse = (page: Page, on: boolean) =>
  page.evaluate((value) => sessionStorage.setItem("refuse", value), on ? "yes" : "no");

const resolvedCount = (page: Page) => page.getByText(/\d+ resolved/).first();

test("a decision in the queue shows at once and saves in the background", async ({ page }) => {
  await slowWrites(page, delayMs);
  await page.goto(`${base}/disagreements?stage=open`);
  await expect(resolvedCount(page)).toContainText("0 resolved");
  await page.getByRole("button", { name: /^T4 / }).click();
  const decide = page.getByRole("complementary", { name: "Decide" });
  await decide.getByRole("button", { name: /Disagree/ }).click();
  await expect(resolvedCount(page)).toContainText("1 resolved");
  expect(await answered(page)).toBe(0);
  await expect.poll(() => answered(page), { timeout: delayMs * 3 }).toBe(1);
  await expect(resolvedCount(page)).toContainText("1 resolved");
  await expect(page.getByTestId("disagreements-not-saved")).toHaveCount(0);
});

test("a refused decision in the queue goes back and saves on Try again", async ({ page }) => {
  await slowWrites(page, delayMs);
  await page.goto(`${base}/disagreements?stage=open`);
  await expect(resolvedCount(page)).toContainText("0 resolved");
  await page.getByRole("button", { name: /^T4 / }).click();
  await refuse(page, true);
  const decide = page.getByRole("complementary", { name: "Decide" });
  await decide.getByRole("button", { name: /Disagree/ }).click();
  await expect(resolvedCount(page)).toContainText("1 resolved");
  expect(await answered(page)).toBe(0);

  const banner = page.getByTestId("disagreements-not-saved");
  await expect(banner).toBeVisible({ timeout: delayMs * 3 });
  await expect(banner).toContainText("1 change was not saved and is back as it was.");
  await expect(resolvedCount(page)).toContainText("0 resolved");

  await refuse(page, false);
  await banner.getByRole("button", { name: "Try again" }).click();
  await expect(resolvedCount(page)).toContainText("1 resolved");
  await expect(banner).toHaveCount(0);
  await expect.poll(() => answered(page), { timeout: delayMs * 4 }).toBe(2);
  await expect(resolvedCount(page)).toContainText("1 resolved");
});

test("settling an outline in the queue shows at once and saves in the background", async ({
  page,
}) => {
  await slowWrites(page, delayMs);
  await page.goto(`${base}/disagreements?stage=open`);
  await page.getByRole("button", { name: /^T5 / }).click();
  const settle = page.getByTestId("outline-settle");
  await expect(settle).toHaveAttribute("data-settled", "none");
  await settle.getByRole("button", { name: "Use this outline" }).first().click();
  await expect(settle).toHaveAttribute("data-settled", "picked");
  expect(await answered(page)).toBe(0);
  await expect.poll(() => answered(page), { timeout: delayMs * 3 }).toBe(1);
  await expect(settle).toHaveAttribute("data-settled", "picked");
});

test("an adjudicator decision shows at once, moves on and saves in the background", async ({
  page,
}) => {
  await slowWrites(page, delayMs);
  await page.goto(`${base}/adjudicate?stage=sent`);
  await expect(page.getByText("0 of 3 decided").first()).toBeVisible();
  await page.getByRole("button", { name: /Disagree/ }).click();
  await expect(page.getByText("1 of 3 decided").first()).toBeVisible();
  expect(await answered(page)).toBe(0);
  await expect.poll(() => answered(page), { timeout: delayMs * 3 }).toBe(1);
  await expect(page.getByText("1 of 3 decided").first()).toBeVisible();
});

test("a refused adjudicator decision goes back and saves on Try again", async ({ page }) => {
  await slowWrites(page, delayMs);
  await page.goto(`${base}/adjudicate?stage=sent`);
  await expect(page.getByText("0 of 3 decided").first()).toBeVisible();
  await refuse(page, true);
  await page.getByRole("button", { name: /Disagree/ }).click();
  await expect(page.getByText("1 of 3 decided").first()).toBeVisible();
  const banner = page.getByTestId("disagreements-not-saved");
  await expect(banner).toBeVisible({ timeout: delayMs * 3 });
  await expect(page.getByText("0 of 3 decided").first()).toBeVisible();
  await refuse(page, false);
  await banner.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByText("1 of 3 decided").first()).toBeVisible();
  await expect(banner).toHaveCount(0);
  await expect.poll(() => answered(page), { timeout: delayMs * 4 }).toBe(2);
});

test("a queue press paints quickly @budget", async ({ page }) => {
  await slowWrites(page, latency);
  await page.goto(`${base}/disagreements?stage=open`);
  await expect(resolvedCount(page)).toContainText("0 resolved");
  const times: number[] = [];
  for (const object of ["T4", "T5"]) {
    await page.getByRole("button", { name: new RegExp(`^${object} `) }).click();
    await armPressTiming(page, { selector: "main", attribute: "text", pattern: "\\d+ resolved" });
    await page.keyboard.press("k");
    const timing = await pressTimingResult(page);
    times.push(Math.round(timing.paintMs));
    await page.waitForTimeout(400);
  }
  console.log(`PRESS disagreement queue paint ms ${times.join(",")}`);
  expect(Math.min(...times)).toBeLessThan(100);
});

test("an adjudication press paints quickly @budget", async ({ page }) => {
  await slowWrites(page, latency);
  await page.goto(`${base}/adjudicate?stage=sent`);
  await expect(page.getByText("0 of 3 decided").first()).toBeVisible();
  const times: number[] = [];
  for (let round = 0; round < 2; round += 1) {
    await armPressTiming(page, {
      selector: "body",
      attribute: "text",
      pattern: "\\d+ of \\d+ decided",
    });
    await page.keyboard.press("k");
    const timing = await pressTimingResult(page);
    times.push(Math.round(timing.paintMs));
    await page.waitForTimeout(400);
  }
  console.log(`PRESS adjudication paint ms ${times.join(",")}`);
  expect(Math.min(...times)).toBeLessThan(100);
});
