import { expect, type Page, test } from "./a11y.ts";

const p07 = "00000000-0000-4000-8003-000000000007";
const rt16 = "00000000-0000-4000-8043-000000000016";
const a1 = "00000000-0000-4000-8005-000000000001";

test.use({ viewport: { width: 1280, height: 720 } });
test.describe.configure({ timeout: 90_000 });

const panel = (page: Page) => page.getByTestId("stage-review-objects");
const under = (page: Page) => page.getByTestId("under-slide-buttons");
const tab = (page: Page, name: string) =>
  page.getByTestId("stage-inspector").getByRole("tab", { name });

async function openGuided(page: Page) {
  await page.goto(`/projects/${p07}/slides/${a1}?task=${rt16}&mode=guided`);
  await expect(panel(page)).toHaveAttribute("data-ready", "true", { timeout: 25_000 });
}

async function choose(page: Page, group: string, name: string) {
  await tab(page, "Display").click();
  const choice = page
    .getByTestId("stage-display")
    .getByRole("radiogroup", { name: group })
    .getByRole("radio", { name });
  await choice.click();
  await expect(choice).toBeChecked();
  await tab(page, "Review").click();
}

async function walk(page: Page) {
  const seen: string[] = [];
  for (let step = 0; step < 5; step += 1) {
    const now = (await panel(page).getAttribute("data-current")) ?? "";
    if (seen.includes(now)) break;
    seen.push(now);
    await page.keyboard.press("j");
    await expect(panel(page)).not.toHaveAttribute("data-current", now);
  }
  return seen;
}

test("the Order choice changes which object comes next in a guided review", async ({ page }) => {
  await openGuided(page);
  const aiOrder = await walk(page);
  await choose(page, "Order", "Least sure first");
  await openGuided(page);
  const leastSure = await walk(page);
  expect(leastSure).not.toEqual(aiOrder);
});

test("the Answer buttons choice moves the answers under the slide and back", async ({ page }) => {
  await openGuided(page);
  const answers = page
    .getByTestId("inspector-objects-foot")
    .getByRole("group", { name: /^Your answer on / });
  await expect(answers).toBeVisible();
  await expect(under(page)).toHaveCount(0);

  await choose(page, "Answer buttons", "Under the slide");
  await expect(answers).toHaveCount(0);
  const stage = await page.getByTestId("slide-stage").boundingBox();
  const bar = await under(page).boundingBox();
  expect(bar?.y).toBeGreaterThanOrEqual((stage?.y ?? 0) + (stage?.height ?? 0) - 1);
  const before = (await panel(page).getAttribute("data-current")) ?? "";
  await under(page).getByRole("button", { name: "Can't tell" }).click();
  await expect(panel(page)).not.toHaveAttribute("data-current", before);

  await choose(page, "Answer buttons", "In the card");
  await expect(under(page)).toHaveCount(0);
  await expect(answers).toBeVisible();
});

test("a new task passes both choices on to its reviewers", async ({ page }) => {
  await page.goto(`/projects/${p07}/tasks/new?scene=how`);
  const flow = page.getByTestId("new-task");
  const pick = (group: string, name: string) =>
    flow.getByRole("radiogroup", { name: group }).getByRole("radio", { name });
  const order = pick("Order", "Least sure first");
  await flow.getByRole("button", { name: /^Display defaults for reviewers/ }).click();
  await order.click();
  await pick("Answer buttons", "Under the slide").click();
  await flow.getByRole("button", { name: "Next" }).click();
  await flow.getByRole("button", { name: /^Create and notify/ }).click();
  await expect(page.getByRole("heading", { name: "RT-16 is out" })).toBeVisible();
  await openGuided(page);
  await expect(under(page)).toBeVisible();
  await tab(page, "Display").click();
  await expect(
    page
      .getByRole("radiogroup", { name: "Order" })
      .getByRole("radio", { name: "Least sure first" }),
  ).toBeChecked();
});

test("a display setting the task locks is read-only text with the task's reason", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const original = window.fetch.bind(window);
    window.fetch = async (input, init) => {
      const response = await original(input, init);
      const url = input instanceof Request ? input.url : String(input);
      if (!response.ok || !/\/my-display$/.test(new URL(url, location.href).pathname)) {
        return response;
      }
      const body = (await response.clone().json()) as { task: { locks?: object } };
      const locks = { ...body.task.locks, order: "Everyone sees the same order" };
      return new Response(JSON.stringify({ ...body, task: { ...body.task, locks } }), {
        status: response.status,
        headers: response.headers,
      });
    };
  });
  await openGuided(page);
  await tab(page, "Display").click();
  const display = page.getByTestId("stage-display");
  await expect(display.getByText("Locked by RT-16: everyone sees the same order")).toBeVisible();
  await expect(display.getByRole("radiogroup", { name: "Answer buttons" })).toHaveCount(1);
  await expect(display.getByRole("radiogroup", { name: "Order" })).toHaveCount(0);
});
