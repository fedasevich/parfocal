import { expect, type Page, test } from "./a11y.ts";
import { askBlind } from "./blind-task.ts";

const p07 = "00000000-0000-4000-8003-000000000007";
const rt14 = "00000000-0000-4000-8007-000000000014";
const cellsSlide = "00000000-0000-4000-8005-000000000008";
const newTask = "/projects/00000000-0000-4000-8003-000000000007/tasks/new";
const a1 = "00000000-0000-4000-8005-000000000001";
const guidedCell = `/tasks/${rt14}/guided?slide=${a1}&scene=grid`;

const stroma = "#6ee7b7";
const immune = "#c084fc";

test.use({ viewport: { width: 1440, height: 900 } });

const badges = (page: Page) => page.locator('[data-slot="type-badge"]');

async function openCell(page: Page, cell: string, mode: "review" | "guided" = "review") {
  await page.goto(`/projects/${p07}/slides/${cellsSlide}?task=${rt14}&object=${cell}&mode=${mode}`);
  await expect(page.getByTestId("stage-review-objects")).toHaveAttribute("data-current", cell, {
    timeout: 30_000,
  });
}

test("the AI's sentence names the type on a badge in the class colour", async ({ page }) => {
  await openCell(page, "C2");
  const foot = page.getByTestId("object-foot");
  await expect(foot).toContainText("The AI says this is an immune cell, only 74% sure.");
  const badge = foot.locator('[data-slot="type-badge"]');
  await expect(badge).toHaveText("immune");
  await expect(badge).toHaveAttribute("data-colour", immune);
  await expect(badge).toHaveCSS("border-top-color", "rgb(192, 132, 252)");
  await expect(foot.locator('[data-slot="certainty-bar"]')).not.toHaveAttribute("data-low");

  await openCell(page, "C3", "guided");
  await expect(
    page.getByRole("heading", { name: "The AI says this is a stroma cell, only 58% sure." }),
  ).toBeVisible();
  await expect(badges(page).first()).toHaveAttribute("data-colour", stroma);
});

test("only low certainty turns amber and carries a mark", async ({ page }) => {
  await page.goto(guidedCell);
  await expect(page.getByText("The AI says this is a tumor cell, only 54% sure.")).toBeVisible();
  const bar = page.locator('[data-slot="certainty-bar"]').first();
  await expect(bar).toHaveAttribute("data-low", "true");
  await expect(bar.locator("svg")).toHaveCount(1);
});

test("a blind task shows no type badge and no certainty", async ({ page }) => {
  await askBlind(page);
  for (const mode of ["review", "guided"] as const) {
    await openCell(page, "C2", mode);
    await expect(page.getByText("What is this cell?").first()).toBeVisible();
    await expect(badges(page)).toHaveCount(0);
    await expect(page.locator('[data-slot^="certainty"]')).toHaveCount(0);
  }
});

test("the disagreements queue shows the AI's type on the same badge", async ({ page }) => {
  await page.goto("/tasks/00000000-0000-4000-8007-000000000014/disagreements");
  await page.locator('[data-slot="type-badge"]').first().waitFor({ timeout: 20_000 });
  await expect(badges(page).first()).toHaveAttribute("data-colour", /^#[0-9a-f]{6}$/);
});

async function expectOneUnit(page: Page, where: string) {
  const calls = page.locator('[data-slot="ai-call"]');
  await expect(calls.first(), where).toBeVisible({ timeout: 30_000 });
  const found = await calls.evaluateAll((all) =>
    all
      .filter((item) => item.getClientRects().length > 0)
      .map((item) => {
        const middle = (box: DOMRect) => (box.top + box.bottom) / 2;
        const end = item.querySelector('[data-slot="certainty-end"]');
        const bar = item.querySelector('[data-slot="certainty-bar"]');
        const text = document.createRange();
        if (end?.firstChild) text.selectNodeContents(end.firstChild);
        const line = Number.parseFloat(getComputedStyle(item).lineHeight) || 20;
        const right = item.parentElement?.getBoundingClientRect().right ?? 0;
        return {
          sameLine:
            end === null ||
            bar === null ||
            Math.abs(middle(text.getBoundingClientRect()) - middle(bar.getBoundingClientRect())) <
              line / 2,
          lines: Math.round(item.getBoundingClientRect().height / line),
          inside: item.getBoundingClientRect().right <= right + 1,
        };
      }),
  );
  expect(found.length, where).toBeGreaterThan(0);
  for (const call of found) {
    expect(call.sameLine, where).toBe(true);
    expect(call.inside, where).toBe(true);
    expect(call.lines, where).toBeLessThanOrEqual(3);
  }
  return found;
}

for (const width of [1024, 1280, 1440]) {
  test(`the sentence stays one unit with its number beside the bar at ${width} px`, async ({
    page,
  }) => {
    test.setTimeout(150_000);
    await page.setViewportSize({ width, height: 720 });
    await page.goto(`/tasks/${rt14}/disagreements?stage=open`);
    for (const call of await expectOneUnit(page, "queue")) expect(call.lines).toBe(1);
    await page.goto(`/tasks/${rt14}/adjudicate?stage=sent`);
    await expectOneUnit(page, "adjudicator");
    await openCell(page, "C3", "guided");
    await expectOneUnit(page, "guided card");
    await openCell(page, "C2");
    await expectOneUnit(page, "objects tab");
    await page.goto(guidedCell);
    await expectOneUnit(page, "guided review");
    await page.goto(`/tasks/${rt14}/cells?slide=${a1}&scene=grid`);
    await expectOneUnit(page, "cells on the slide");
    await page.goto(`${newTask}?scene=check`);
    await page.getByRole("radio", { name: /^Agree with the AI/ }).click();
    await page.getByRole("button", { name: "Preview", exact: true }).click();
    await expectOneUnit(page, "question preview");
  });
}
