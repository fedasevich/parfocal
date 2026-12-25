import { expect, type Page, test } from "./a11y.ts";

const p07 = "00000000-0000-4000-8003-000000000007";
const rt14 = "00000000-0000-4000-8007-000000000014";
const a1 = "00000000-0000-4000-8005-000000000001";

test.use({ viewport: { width: 1280, height: 800 } });
test.describe.configure({ timeout: 180_000 });

const panel = (page: Page) => page.getByTestId("stage-review-objects");
const offer = (page: Page) => page.getByTestId("learner-offer");

async function onlyMyAnswers(page: Page) {
  await page.addInitScript(() => {
    const original = window.fetch.bind(window);
    const mine = new Set<string>();
    window.fetch = async (input, init) => {
      const url = input instanceof Request ? input.url : String(input);
      const method = init?.method ?? (input instanceof Request ? input.method : "GET");
      const path = decodeURIComponent(new URL(url, location.href).pathname);
      if (method !== "GET") mine.add(path.split("/").at(-1) ?? "");
      const response = await original(input, init);
      if (method !== "GET" || !response.ok || !/\/decisions$/.test(path)) return response;
      const listed = (await response.clone().json()) as { object: string }[];
      return new Response(JSON.stringify(listed.filter((item) => mine.has(item.object))), {
        status: response.status,
        headers: response.headers,
      });
    };
  });
}

async function correct(page: Page, index: number) {
  const cell = page
    .getByTestId("stage-cells-grid")
    .getByRole("button", { name: /C\d+ tumor \d+%/ })
    .first();
  const name = (await cell.getAttribute("aria-label")) ?? (await cell.textContent()) ?? "";
  const object = /\S*C\d+/.exec(name)?.[0] ?? "";
  await cell.click();
  await expect(panel(page)).toHaveAttribute("data-current", object);
  await page.keyboard.press(index % 2 === 0 ? "2" : "4");
  await expect(cell).not.toHaveAccessibleName(name);
}

test("ten corrected cells offer to retype similar ones, and nothing of it loads before", async ({
  page,
}) => {
  const loaded: string[] = [];
  page.on("request", (request) => {
    if (/stage-learner/.test(request.url())) loaded.push(request.url());
  });
  await onlyMyAnswers(page);
  await page.goto(`/projects/${p07}/slides/${a1}?task=${rt14}&mode=guided`);
  await expect(panel(page)).toHaveAttribute("data-ready", "true", { timeout: 25_000 });
  await page.getByRole("button", { name: "Got it, start" }).click();
  await panel(page)
    .getByRole("button", { name: /^Cells/ })
    .click();
  await expect(page.getByTestId("stage-cells-grid")).toBeVisible();
  const workers = page.workers().length;
  for (let index = 0; index < 9; index += 1) await correct(page, index);
  await expect(offer(page)).toHaveCount(0);
  expect(loaded).toEqual([]);
  expect(page.workers().length).toBeLessThanOrEqual(workers);

  await correct(page, 9);
  await expect(offer(page)).toBeVisible({ timeout: 60_000 });
  expect(loaded.length).toBeGreaterThan(0);
  const waiting = Number(await offer(page).getAttribute("data-open"));
  const object = (await panel(page).getAttribute("data-current")) ?? "";
  await offer(page)
    .getByRole("button", { name: /^Retype to / })
    .click();
  await expect(offer(page)).toHaveAttribute("data-open", String(waiting - 1));
  await expect(panel(page)).not.toHaveAttribute("data-current", object);
});
