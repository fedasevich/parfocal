import { expect, type Page, test } from "./a11y.ts";

const p07 = "00000000-0000-4000-8003-000000000007";
const a1 = "00000000-0000-4000-8005-000000000001";
const camelyon = "00000000-0000-4000-8006-000000000001";
const pathoSam = "00000000-0000-4000-8006-000000000002";

async function drawn(page: Page) {
  await expect(page.getByTestId("slide-stage")).toHaveAttribute("data-state", "ready", {
    timeout: 30_000,
  });
  await expect(page.locator("[data-compare]")).toHaveAttribute("data-compare", "drawn", {
    timeout: 30_000,
  });
}

test("every result set name in a pane's menu shows whole inside the menu", async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1100, height: 800 });
  await page.goto(`/projects/${p07}/slides/${a1}?layout=compare&with=${a1}`);
  await drawn(page);
  await page.getByTestId("pane-set-right").click();
  const menu = page.locator('[data-slot="select-content"]');
  await expect(menu.getByRole("option", { name: /PathoSAM/ })).toBeVisible();
  await expect(menu.getByRole("option", { name: /PathoSAM/ })).toContainText(/\d cells$/);
  const clipped = await menu.evaluate((popup) => {
    const edge = popup.getBoundingClientRect().right;
    return [...popup.querySelectorAll<HTMLElement>('[data-slot="pane-set-option"] > span')]
      .filter(
        (name) =>
          name.scrollWidth > name.clientWidth + 1 || name.getBoundingClientRect().right > edge,
      )
      .map((name) => name.textContent);
  });
  expect(clipped).toEqual([]);
});

async function chooseSet(page: Page, side: string, name: RegExp) {
  await page.getByTestId(`pane-set-${side}`).click();
  await page.getByRole("option", { name }).filter({ visible: true }).click();
  await expect(page.getByRole("listbox").filter({ visible: true })).toHaveCount(0);
}

test("each pane of one slide shows its own result set, and a reload keeps both", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await page.goto(`/projects/${p07}/slides/${a1}?layout=compare&with=${a1}`);
  await drawn(page);
  await expect(page.getByTestId("pane-set-left")).toContainText("Every result set");
  await expect(page.getByTestId("pane-set-right")).toContainText("No result set");

  await chooseSet(page, "right", /PathoSAM/);
  await expect(page).toHaveURL(new RegExp(`withSet=${pathoSam}`));
  await chooseSet(page, "left", /CAMELYON tumor model/);
  await expect(page).toHaveURL(new RegExp(`[?&]set=${camelyon}`));
  await expect(page).toHaveURL(new RegExp(`with=${a1}`));

  const left = page.locator('[data-pane="left"]');
  const right = page.locator('[data-pane="right"]');
  await expect(left).toHaveAttribute("data-set", camelyon);
  await expect(right).toHaveAttribute("data-set", pathoSam);
  await expect(page.getByTestId("result-set-cells")).toHaveCount(0);
  await expect
    .poll(
      async () => Number(await right.getByTestId("still-engine").getAttribute("data-objects")),
      {
        timeout: 45_000,
      },
    )
    .toBeGreaterThan(100);

  await page.reload();
  await drawn(page);
  await expect(left).toHaveAttribute("data-set", camelyon);
  await expect(right).toHaveAttribute("data-set", pathoSam);
  await expect(page.getByTestId("pane-set-left")).toContainText("CAMELYON tumor model");
  await expect(page.getByTestId("pane-set-right")).toContainText("PathoSAM");

  await chooseSet(page, "right", /^No result set/);
  await expect(page).not.toHaveURL(/withSet=/);
  await expect(right).not.toHaveAttribute("data-set", /.+/);
});

test("the right pane brings in the left slide to compare one of its result sets", async ({
  page,
}) => {
  test.setTimeout(90_000);
  await page.goto(`/projects/${p07}/slides/${a1}?layout=compare`);
  await drawn(page);
  await expect(page).not.toHaveURL(new RegExp(`with=${a1}`));
  await page.keyboard.press("Escape");
  await expect(page.getByRole("listbox", { name: "Slide for the right side" })).toHaveCount(0);
  await chooseSet(page, "right", /PathoSAM/);
  await expect(page).toHaveURL(new RegExp(`with=${a1}`));
  await expect(page).toHaveURL(new RegExp(`withSet=${pathoSam}`));
  await expect(page.locator('[data-pane="right"]')).toHaveAttribute("data-set", pathoSam);
});

test("a reload in compare keeps the magnification the whole slide was read at", async ({
  page,
}) => {
  test.setTimeout(120_000);
  const zoom = async () =>
    Number(
      ((await page.getByTestId("slide-host").getAttribute("data-camera")) ?? "").split(",")[2],
    );
  await page.goto(`/projects/${p07}/slides/${a1}?x=0.4&y=0.4&z=4`);
  await expect(page.getByTestId("slide-stage")).toHaveAttribute("data-state", "ready", {
    timeout: 30_000,
  });
  await expect.poll(zoom).not.toBeNaN();
  const read = await zoom();
  await page.getByTestId("rail-compare").click();
  await drawn(page);
  await expect(page).not.toHaveURL(/[?&]z=4(&|$)/);
  expect(await zoom()).toBeCloseTo(read, 1);
  await page.reload();
  await drawn(page);
  await expect.poll(zoom).toBeCloseTo(read, 1);
});
