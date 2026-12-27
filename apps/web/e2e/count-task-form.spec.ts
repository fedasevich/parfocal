import type { TaskDraft } from "@parfocal/api-client";
import { expect, type Page, test } from "./a11y.ts";

const p07 = "00000000-0000-4000-8003-000000000007";
const a1 = "00000000-0000-4000-8005-000000000001";
const pathoSam = "00000000-0000-4000-8006-000000000002";
const form = `/projects/${p07}/tasks/new`;

test.use({ viewport: { width: 1440, height: 900 } });

const flow = (page: Page) => page.getByTestId("new-task");
const next = (page: Page) => flow(page).getByRole("button", { name: "Next" }).click();
const onStep = (page: Page, step: string) =>
  expect(flow(page).locator('[aria-current="step"]')).toHaveText(new RegExp(step));

async function sendTask(page: Page) {
  const created = page.waitForRequest(
    (request) => request.method() === "POST" && /\/review-tasks$/.test(request.url()),
  );
  await flow(page)
    .getByRole("button", { name: /^Create and notify/ })
    .click();
  return (await created).postDataJSON() as TaskDraft;
}

test("a counting task is created from the address, together in one count", async ({ page }) => {
  await page.goto(`${form}?kind=count&slide=${a1}&resultSet=${pathoSam}&as=DH`);
  await expect(flow(page).getByRole("heading", { name: "New counting task" })).toBeVisible();
  await expect(page).not.toHaveURL(/kind=|slide=|resultSet=/);
  await expect(
    flow(page).getByRole("radio", { name: /Count stained cells/, checked: true }),
  ).toHaveCount(1);
  await next(page);
  await onStep(page, "Slides");
  await expect(flow(page).getByText("1 slide picked, all with cells to count.")).toBeVisible();
  await expect(flow(page).getByText("Study template")).toHaveCount(0);
  await expect(
    flow(page)
      .getByRole("radiogroup", { name: "Cells to count" })
      .getByRole("radio", { name: /PathoSAM/, checked: true }),
  ).toHaveCount(1);
  await next(page);
  await onStep(page, "People");
  await expect(
    flow(page).getByRole("radio", { name: /Together in one count/, checked: true }),
  ).toHaveCount(1);
  await expect(flow(page).getByText("How the work is split")).toHaveCount(0);
  await next(page);
  await onStep(page, "What to count");
  await expect(flow(page).getByRole("textbox", { name: "Start cutoff" })).toHaveValue("0.20");
  await expect(flow(page).getByText("Decision question")).toHaveCount(0);
  await next(page);
  await onStep(page, "How it runs");
  await expect(flow(page).getByText("Blind review")).toHaveCount(0);
  await next(page);
  await onStep(page, "Send");
  await expect(flow(page).getByText("The whole slide")).toBeVisible();
  const body = await sendTask(page);
  expect(body).toMatchObject({
    kind: "count",
    count: { way: "together", cutoff: 0.2, undefined: 0.03 },
    slide_ids: [a1],
    result_sets: [{ slide_id: a1, result_set_id: pathoSam }],
    split: "everyone",
    only_inside: null,
  });
  expect(body).not.toHaveProperty("decision");
  await expect(page.getByRole("heading", { name: /is out$/ })).toBeVisible();
});

test("each on their own, with a cutoff and a region, is sent as chosen", async ({ page }) => {
  await page.goto(`${form}?kind=count&slide=${a1}&resultSet=${pathoSam}&step=reviewers&as=DH`);
  await onStep(page, "People");
  await flow(page)
    .getByRole("radio", { name: /Each on their own/ })
    .click();
  await expect(
    flow(page).getByText("nobody sees the others until everyone has submitted"),
  ).toBeVisible();
  await next(page);
  const cutoff = flow(page).getByRole("textbox", { name: "Start cutoff" });
  await cutoff.fill("0.35");
  await cutoff.press("Tab");
  await flow(page).getByRole("combobox", { name: "Regions of interest" }).click();
  await page.getByRole("option").first().click();
  await page.keyboard.press("Escape");
  await expect(flow(page).getByText("Only cells inside these regions are counted.")).toBeVisible();
  await next(page);
  await next(page);
  await expect(flow(page).getByText(/^Only inside /)).toBeVisible();
  const body = await sendTask(page);
  expect(body.count).toEqual({ way: "own", cutoff: 0.35, undefined: 0.03 });
  expect(body.only_inside).toHaveLength(1);
});

test("only slides with finished cells are picked and the others say why they cannot be", async ({
  page,
}) => {
  await page.goto(`${form}?step=kind&as=DH`);
  await flow(page)
    .getByRole("radio", { name: /Count stained cells/ })
    .click();
  await next(page);
  await expect(
    flow(page).getByText(
      /^\d+ slides? picked, all with cells to count\. \d+ slides without finished cells cannot be picked\.$/,
    ),
  ).toBeVisible();
  const blocked = flow(page)
    .locator("label[data-slide-id]")
    .filter({ hasText: "No finished cells, so it cannot be picked" });
  await expect(blocked.first()).toBeVisible();
  await expect(blocked.first().getByRole("checkbox")).toBeDisabled();
  await expect(blocked.getByRole("checkbox", { checked: true })).toHaveCount(0);
  await flow(page).getByRole("button", { name: "Select all" }).click();
  await expect(blocked.getByRole("checkbox", { checked: true })).toHaveCount(0);
  await expect(flow(page).getByText(/left out/)).toHaveCount(0);
});
