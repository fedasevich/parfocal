import { expect, type Page, test } from "./a11y.ts";

const p07 = "00000000-0000-4000-8003-000000000007";
const rt14 = "00000000-0000-4000-8007-000000000014";
const cellsSlide = "00000000-0000-4000-8005-000000000008";

test.use({ viewport: { width: 1440, height: 900 } });

async function delaySubmit(page: Page) {
  await page.addInitScript((slide) => {
    const real = window.fetch.bind(window);
    window.fetch = async (input, init) => {
      const url = input instanceof Request ? input.url : String(input);
      const method = input instanceof Request ? input.method : (init?.method ?? "GET");
      const path = new URL(url, window.location.href).pathname;
      if (method === "POST" && path.endsWith("/submit")) {
        sessionStorage.setItem("submits", String(Number(sessionStorage.getItem("submits")) + 1));
        await new Promise((resolve) => setTimeout(resolve, 1500));
      }
      if (method === "GET" && path.endsWith(`/slides/${slide}/objects`)) {
        sessionStorage.setItem("objects", String(Number(sessionStorage.getItem("objects")) + 1));
      }
      return real(input, init);
    };
  }, cellsSlide);
}

const count = (page: Page, name: string) =>
  page.evaluate((key) => Number(sessionStorage.getItem(key)), name);

async function agreeTheRest(page: Page) {
  await page.goto(`/projects/${p07}/slides/${cellsSlide}?task=${rt14}&mode=cells`);
  await expect(page.getByTestId("slide-stage")).toHaveAttribute("data-state", "ready", {
    timeout: 60_000,
  });
  const grid = page.getByTestId("stage-cells-grid");
  await grid.getByRole("button", { name: /Agree with the rest/ }).click();
  await grid.getByRole("button", { name: /Agree with 3/ }).click();
  await expect(page.getByText("3 cells marked agree")).toBeVisible();
}

async function switchTo(page: Page, mode: "review" | "guided") {
  const modes = page.getByTestId("live-top-bar").getByTestId("mode-switch");
  await modes.getByRole("radio", { name: "Guided" }).click();
  await expect(page).toHaveURL(/mode=guided/);
  if (mode === "review") {
    await modes.getByRole("radio", { name: "Review" }).click();
    await expect(page).toHaveURL(/mode=review/);
  }
}

for (const mode of ["review", "guided"] as const) {
  test(`${mode} mode: Submit spins, then the dialog opens over the same loaded slide`, async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const slideRequests: string[] = [];
    page.on("request", (request) => {
      if (request.url().includes(cellsSlide)) slideRequests.push(request.url());
    });
    await delaySubmit(page);
    await agreeTheRest(page);
    await switchTo(page, mode);
    await expect(page.getByTestId("slide-stage")).toHaveAttribute("data-state", "ready", {
      timeout: 20_000,
    });
    if (mode === "guided") {
      await page
        .getByRole("button", { name: "Got it, start" })
        .click({ timeout: 5_000 })
        .catch(() => undefined);
    }

    const submit = page.getByTestId("top-submit");
    await expect(submit).toBeEnabled({ timeout: 15_000 });
    await expect.poll(() => count(page, "objects")).toBeGreaterThan(0);

    expect(slideRequests.length).toBeGreaterThan(0);
    await page.waitForTimeout(500);
    const objectsBefore = await count(page, "objects");
    const requestsBefore = slideRequests.length;
    const url = page.url();

    await submit.click();
    const confirmDialog = page.getByTestId("submit-dialog");
    await expect(confirmDialog).toBeVisible();
    const confirm = confirmDialog.getByTestId("dialog-submit");
    await expect(confirm).toBeEnabled();
    await confirm.click();
    await expect(confirm.locator('[data-slot="button-spinner"]')).toBeVisible();
    await expect(confirm).toHaveAttribute("aria-busy", "true");
    await expect(confirm).toContainText("Submitting");

    const dialog = page.getByRole("dialog", { name: /submitted/ });
    await expect(dialog).toBeVisible({ timeout: 10_000 });
    await expect(submit).toBeDisabled();
    await expect(submit).toHaveAttribute("data-submitted", "true");
    await expect(page.getByTestId("slide-stage")).toHaveAttribute("data-state", "ready");
    expect(page.url()).toBe(url);

    await page.waitForTimeout(1500);
    expect(await count(page, "objects")).toBe(objectsBefore);
    expect(
      slideRequests.slice(requestsBefore).filter((url) => !/\/(submit|agreement)$/.test(url)),
    ).toEqual([]);
    expect(await count(page, "submits")).toBe(1);
  });
}

test("the dialog keeps its actions and keys without touching the slide", async ({ page }) => {
  test.setTimeout(120_000);
  await delaySubmit(page);
  await agreeTheRest(page);
  await switchTo(page, "review");
  await expect(page.getByTestId("slide-stage")).toHaveAttribute("data-state", "ready", {
    timeout: 20_000,
  });
  const submit = page.getByTestId("top-submit");
  await expect(submit).toBeEnabled({ timeout: 15_000 });
  await submit.click();
  const confirmDialog = page.getByTestId("submit-dialog");
  await expect(confirmDialog).toBeVisible();
  await confirmDialog.getByTestId("dialog-submit").click();
  const dialog = page.getByRole("dialog", { name: /submitted/ });
  await expect(dialog).toBeVisible({ timeout: 10_000 });
  await expect(dialog).toContainText("Opens by itself in");
  await page.keyboard.press("a");
  await expect(dialog).toContainText("Stays open until you pick");
  await dialog.getByRole("button", { name: "See where we differ" }).click();
  await expect(dialog).toHaveCount(0);
  expect(await count(page, "submits")).toBe(1);
});

test("a direct link to the submitted address still shows the dialog", async ({ page }) => {
  await page.goto(`/tasks/${rt14}/submitted?slide=${cellsSlide}`);
  await expect(page.getByRole("dialog", { name: /submitted/ })).toBeVisible({ timeout: 20_000 });
});
