import { expect, test } from "./a11y.ts";

const p07 = "00000000-0000-4000-8003-000000000007";
const a1 = "00000000-0000-4000-8005-000000000001";
const rt14 = "00000000-0000-4000-8004-000000000014";

test.use({ viewport: { width: 1440, height: 900 } });

test("Look outside a task offers Start a task with this slide, and the form opens with it filled in", async ({
  page,
}) => {
  await page.goto(`/projects/${p07}/slides/${a1}?as=DH`);
  await expect(page.getByTestId("slide-stage")).toHaveAttribute("data-workspace", "look", {
    timeout: 20_000,
  });
  await page.getByTestId("start-task-with-slide").click();

  await expect(page).toHaveURL(new RegExp(`/projects/${p07}/tasks/new`));
  const flow = page.getByTestId("new-task");
  await expect(flow).toBeVisible();
  await expect(flow.locator('[aria-current="step"]')).toHaveText(/Kind/);
  await expect(page).not.toHaveURL(/slide=/);

  await flow.getByRole("button", { name: "Next" }).click();
  await expect(flow.locator('[aria-current="step"]')).toHaveText(/Slides/);
  await expect(flow.getByText(/^1 slide picked/)).toBeVisible();
  await expect(
    flow
      .getByRole("radiogroup", { name: "Objects to check" })
      .getByRole("radio", { checked: true }),
  ).toHaveCount(1);
});

test("the form is filled in with the one result set the Display toggles leave shown", async ({
  page,
}) => {
  test.setTimeout(60_000);
  await page.goto(`/projects/${p07}/slides/${a1}?as=DH`);
  await expect(page.getByTestId("slide-stage")).toHaveAttribute("data-workspace", "look", {
    timeout: 20_000,
  });
  await page.getByTestId("stage-inspector").getByRole("tab", { name: "Display" }).click();
  const toggles = page.getByTestId("result-set-toggles");
  const rows = toggles.getByTestId("result-set-toggle");
  await expect(rows.first()).toBeVisible();
  for (const row of await rows.all()) {
    if ((await row.textContent())?.includes("PathoSAM")) continue;
    const mark = row.getByRole("switch");
    if ((await mark.getAttribute("aria-checked")) === "true") await mark.click();
  }
  await page.getByTestId("start-task-with-slide").click();
  const flow = page.getByTestId("new-task");
  await expect(flow).toBeVisible();
  await flow.getByRole("button", { name: "Next" }).click();
  await expect(
    flow
      .getByRole("radiogroup", { name: "Objects to check" })
      .getByRole("radio", { name: /PathoSAM/, checked: true }),
  ).toHaveCount(1);
});

test("inside a task the viewer top bar has no Start a task action", async ({ page }) => {
  await page.goto(`/projects/${p07}/slides/${a1}?task=${rt14}&mode=review&as=DH`);
  await expect(page.getByTestId("live-top-bar")).toBeVisible({ timeout: 20_000 });
  await expect(page.getByTestId("start-task-with-slide")).toHaveCount(0);
});
