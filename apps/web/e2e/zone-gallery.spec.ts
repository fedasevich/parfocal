import { expect, type Page, test } from "./a11y.ts";

const p07 = "00000000-0000-4000-8003-000000000007";
const rt14 = "00000000-0000-4000-8007-000000000014";
const a1 = "00000000-0000-4000-8005-000000000001";

test.use({ viewport: { width: 1440, height: 900 } });
test.describe.configure({ timeout: 90_000 });

const panel = (page: Page) => page.getByTestId("stage-review-objects");

async function sampleRandomCells(page: Page) {
  await page.addInitScript(() => {
    const original = window.fetch.bind(window);
    window.fetch = async (input, init) => {
      const url = input instanceof Request ? input.url : String(input);
      const response = await original(input, init);
      const path = new URL(url, location.href).pathname;
      if (!response.ok || !/\/review-tasks\/[^/]+$/.test(path)) return response;
      const task = (await response.clone().json()) as { scope: object };
      const scope = { ...task.scope, kind: "random-cells" };
      return new Response(JSON.stringify({ ...task, scope, scopes: [scope] }), {
        status: response.status,
        headers: response.headers,
      });
    };
  });
}

test("a zone where the AI is unsure opens at its first open cell, by mouse, and the answer is saved", async ({
  page,
}) => {
  await sampleRandomCells(page);
  await page.goto(`/projects/${p07}/slides/${a1}?task=${rt14}&mode=review`);
  await expect(panel(page)).toHaveAttribute("data-ready", "true", { timeout: 25_000 });
  const zones = panel(page).getByRole("list", { name: "Zones where the AI is unsure" });
  await zones.getByRole("button", { name: /^Zone 1(?!\d)/ }).click();
  await expect(panel(page)).toHaveAttribute("data-current", /C\d+$/);
  const cell = (await panel(page).getAttribute("data-current")) ?? "";
  const bar = page.getByTestId("cell-type-bar");
  await expect(bar).toHaveAttribute("aria-label", `Type for ${cell}`);
  const saved = page.waitForRequest(
    (request) =>
      request.method() === "PUT" &&
      decodeURIComponent(request.url()).endsWith(`/${cell}`) &&
      (request.postDataJSON() as { value: string }).value === "agree",
  );
  await bar.getByRole("button", { name: /Agree/ }).click();
  await saved;
  await expect(bar).toHaveAttribute("data-chosen", "keep");
});

for (const via of ["button", "key"] as const) {
  test(`Rest look right agrees with every open cell of the open zone by ${via}, and Undo opens them again`, async ({
    page,
  }) => {
    await sampleRandomCells(page);
    await page.goto(`/projects/${p07}/slides/${a1}?task=${rt14}&mode=review&answers=none`);
    await expect(panel(page)).toHaveAttribute("data-ready", "true", { timeout: 25_000 });
    const zones = panel(page).getByRole("list", { name: "Zones where the AI is unsure" });
    const rest = zones.getByRole("button", { name: /^Rest look right/ });
    await expect(rest).toHaveCount(0);
    await zones.getByRole("button", { name: /^Zone 1(?!\d)/ }).click();
    await expect(rest).toBeEnabled();
    const answered = async () => Number(await panel(page).getAttribute("data-answered-cells"));
    const before = await answered();
    const sent = page.waitForRequest(
      (request) => request.method() !== "GET" && /decisions/.test(request.url()),
    );
    if (via === "button") await rest.click();
    else await page.keyboard.press("Shift+K");
    const body = JSON.stringify((await sent).postDataJSON());
    await expect(rest).toBeDisabled();
    const added = (await answered()) - before;
    expect(added).toBeGreaterThan(1);
    expect(body.match(/"agree"/g)).toHaveLength(added);
    const toast = page.locator('[data-slot="undo-toast-host"] [data-slot="toast"]');
    await expect(toast).toContainText(`${added} cells marked agree`);
    await toast.getByRole("button", { name: "Undo" }).click();
    await expect.poll(answered).toBe(before);
    await expect(rest).toBeEnabled();
  });
}

test("a hidden confidence takes the average out of every zone and Number brings it back", async ({
  page,
}) => {
  await sampleRandomCells(page);
  await page.goto(`/projects/${p07}/slides/${a1}?task=${rt14}&mode=review`);
  await expect(panel(page)).toHaveAttribute("data-ready", "true", { timeout: 25_000 });
  const zones = panel(page).getByRole("list", { name: "Zones where the AI is unsure" });
  const tab = (name: RegExp) => page.getByTestId("stage-inspector").getByRole("tab", { name });
  const choose = async (name: string) => {
    await tab(/^Display/).click();
    const choice = page
      .getByTestId("stage-display")
      .getByRole("radiogroup", { name: "Confidence" })
      .getByRole("radio", { name });
    await choice.click();
    await expect(choice).toBeChecked();
    await tab(/^Objects/).click();
  };
  await expect(zones).toContainText(/\d+% sure on average/);
  await choose("Hidden");
  await expect(zones).toContainText(/\d+ cells?, \d+ open/);
  await expect(zones).not.toContainText("%");
  await choose("Number");
  await expect(zones).toContainText(/\d+% sure on average/);
});
