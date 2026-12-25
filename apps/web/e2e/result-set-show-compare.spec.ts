import { expect, type Page, test } from "./a11y.ts";

const p07 = "00000000-0000-4000-8003-000000000007";
const a1 = "00000000-0000-4000-8005-000000000001";
const camelyon = "00000000-0000-4000-8006-000000000001";
const pathoSam = "00000000-0000-4000-8006-000000000002";

async function openRow(page: Page, name: string) {
  await page.goto(`/projects/${p07}?tab=slides&sets=${a1}`);
  const list = page.getByTestId("result-sets");
  await expect(list).toBeVisible();
  return list
    .locator("div.grid", { hasText: name })
    .filter({ has: page.getByRole("button", { name: "Show", exact: true }) })
    .last();
}

async function ready(page: Page) {
  await expect(page.getByTestId("slide-stage")).toHaveAttribute("data-state", "ready", {
    timeout: 30_000,
  });
}

test("Show opens the slide with only the chosen result set shown", async ({ page }) => {
  test.setTimeout(60_000);
  const row = await openRow(page, "CAMELYON tumor model");
  await row.getByRole("button", { name: "Show", exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/slides/${a1}\\?.*set=${camelyon}`));
  await expect(page).not.toHaveURL(/layout=compare/);
  await ready(page);
  await page.getByTestId("stage-inspector").getByRole("tab", { name: "Display" }).click();
  const toggles = page.getByTestId("result-set-toggle");
  await expect(toggles).toHaveCount(2);
  await expect(toggles.filter({ hasText: "CAMELYON tumor model" })).toHaveAttribute(
    "data-shown",
    "true",
  );
  await expect(toggles.filter({ hasText: "PathoSAM" })).not.toHaveAttribute("data-shown", "true");
  await toggles.filter({ hasText: "PathoSAM" }).getByRole("switch").click();
  await expect(toggles.filter({ hasText: "PathoSAM" })).toHaveAttribute("data-shown", "true");
});

test("Open still shows every result set", async ({ page }) => {
  await page.goto(`/projects/${p07}/slides/${a1}`);
  await ready(page);
  await page.getByTestId("stage-inspector").getByRole("tab", { name: "Display" }).click();
  const toggles = page.getByTestId("result-set-toggle");
  await expect(toggles).toHaveCount(2);
  await expect(toggles.first()).toHaveAttribute("data-shown", "true");
  await expect(toggles.last()).toHaveAttribute("data-shown", "true");
});

async function setup(page: Page, name: string) {
  const row = await openRow(page, name);
  await row.getByRole("button", { name: "Compare", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: /^Compare / });
  await expect(dialog).toBeVisible();
  return dialog;
}

test("Compare opens two panes with the chosen result set in one and the other set in the other", async ({
  page,
}) => {
  const dialog = await setup(page, "PathoSAM");
  await expect(dialog.getByRole("radio", { name: /^CAMELYON tumor model/ })).toBeChecked();
  await expect(dialog.getByText(/^\d+ regions?(, [\d,]+ cells?)?$/)).toHaveCount(2);
  await dialog.getByRole("button", { name: /^Compare/ }).click();
  await expect(page).toHaveURL(new RegExp(`/slides/${a1}\\?.*layout=compare.*`));
  await expect(page).toHaveURL(new RegExp(`with=${a1}`));
  await expect(page).toHaveURL(new RegExp(`set=${pathoSam}`));
  await expect(page).toHaveURL(new RegExp(`withSet=${camelyon}`));
  await ready(page);
  await expect(page.locator("[data-compare]")).toHaveAttribute("data-compare", "drawn", {
    timeout: 30_000,
  });
  await expect(page.locator("[data-pane]")).toHaveCount(2);
  await expect(page.locator('[data-pane="left"]')).toHaveAttribute("data-set", pathoSam);
  await expect(page.locator('[data-pane="right"]')).toHaveAttribute("data-set", camelyon);
});

test("Compare with no other result set leaves the other pane bare", async ({ page }) => {
  await page.goto(`/projects/${p07}/slides/${a1}?layout=compare&with=${a1}&set=${camelyon}`);
  await ready(page);
  await expect(page.locator("[data-compare]")).toHaveAttribute("data-compare", "drawn", {
    timeout: 30_000,
  });
  await expect(page.locator('[data-pane="left"]')).toHaveAttribute("data-set", camelyon);
  await expect(page.locator('[data-pane="right"]')).not.toHaveAttribute("data-set", /.+/);
});

test("Compare draws the cells of the right pane result set", async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto(
    `/projects/${p07}/slides/${a1}?layout=compare&with=${a1}&set=${camelyon}&withSet=${pathoSam}`,
  );
  await ready(page);
  const engine = page.locator('[data-pane="right"] [data-testid="still-engine"]');
  await expect(page.locator('[data-pane="right"]')).toHaveAttribute("data-set", pathoSam);
  await expect
    .poll(async () => Number(await engine.getAttribute("data-objects")), { timeout: 45_000 })
    .toBeGreaterThan(100);
  await expect
    .poll(async () => Number(await engine.getAttribute("data-overlays")), { timeout: 45_000 })
    .toBeGreaterThan(0);
});

test("Compare draws the cells of the left pane result set", async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto(
    `/projects/${p07}/slides/${a1}?layout=compare&with=${a1}&set=${pathoSam}&withSet=${camelyon}`,
  );
  await ready(page);
  const cells = page.getByTestId("result-set-cells");
  await expect(cells).toHaveAttribute("data-set", pathoSam, { timeout: 30_000 });
  await expect
    .poll(async () => Number(await cells.getAttribute("data-cells")), { timeout: 45_000 })
    .toBeGreaterThan(0);
});

test("the compare setup puts the same slide with no set on the right", async ({ page }) => {
  const dialog = await setup(page, "CAMELYON tumor model");
  await expect(dialog.getByRole("radio", { name: /^PathoSAM/ })).toBeChecked();
  await dialog.getByRole("radio", { name: "A1 · H&E, slide only" }).click();
  await dialog.getByRole("button", { name: /^Compare/ }).click();
  await expect(page).toHaveURL(new RegExp(`with=${a1}`));
  await expect(page).toHaveURL(new RegExp(`set=${camelyon}`));
  await expect(page).not.toHaveURL(/withSet=/);
  await ready(page);
  await expect(page.locator('[data-pane="left"]')).toHaveAttribute("data-set", camelyon);
  await expect(page.locator('[data-pane="right"]')).not.toHaveAttribute("data-set", /.+/);
});

test("the compare setup can leave the right slide to pick in the viewer, or be closed", async ({
  page,
}) => {
  let dialog = await setup(page, "PathoSAM");
  await dialog.getByRole("button", { name: /^Cancel/ }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page).not.toHaveURL(/layout=compare/);

  dialog = await setup(page, "PathoSAM");
  await dialog.getByRole("radio", { name: /Pick a slide in the viewer/ }).click();
  await dialog.getByRole("button", { name: /^Compare/ }).click();
  await expect(page).toHaveURL(/layout=compare/);
  await expect(page).not.toHaveURL(/with=/);
  await ready(page);
  await expect(page.getByRole("listbox", { name: "Slide for the right side" })).toBeVisible();
});
