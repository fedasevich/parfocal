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

test("the AI's answer names the type on a badge in the class colour", async ({ page }) => {
  await openCell(page, "C2");
  const foot = page.getByTestId("object-foot");
  await expect(foot.locator('[data-slot="certainty"]')).toHaveText("74% sure");
  await expect(foot).toContainText("Do you agree that this is an immune cell?");
  const badge = foot.locator('[data-slot="type-badge"]');
  await expect(badge).toHaveText("Immune");
  await expect(badge).toHaveAttribute("data-colour", immune);
  await expect(badge).toHaveCSS("border-top-color", "rgb(192, 132, 252)");
  await expect(foot.locator('[data-slot="certainty-mark"]')).toHaveCount(0);

  await openCell(page, "C3", "guided");
  await expect(
    page.getByRole("heading", { name: "Do you agree that this is a stroma cell?" }),
  ).toBeVisible();
  await expect(badges(page).first()).toHaveAttribute("data-colour", stroma);
});

test("only low certainty turns amber and carries a mark", async ({ page }) => {
  await page.goto(guidedCell);
  await expect(page.getByText("Do you agree that this is a tumor cell?")).toBeVisible();
  const certainty = page.locator('[data-slot="certainty"]').first();
  await expect(certainty).toHaveText("54% sure");
  const mark = certainty.locator('[data-slot="certainty-mark"]');
  await expect(mark).toHaveAttribute("data-low", "true");
  await expect(mark.locator("svg")).toHaveCount(1);
});

test("a blind task shows no type badge and no certainty", async ({ page }) => {
  await askBlind(page);
  for (const mode of ["review", "guided"] as const) {
    await openCell(page, "C2", mode);
    await expect(page.getByText("What is this cell?").first()).toBeVisible();
    await expect(badges(page)).toHaveCount(0);
    await expect(page.locator('[data-slot^="certainty"], [data-slot="ai-answer"]')).toHaveCount(0);
    await expect(page.locator('[data-part="ai"]')).toHaveCount(0);
    await expect(page.getByText(/% sure|very sure|fairly sure|Do you agree/)).toHaveCount(0);
  }
});

test("the disagreements queue shows the AI's type on the same badge", async ({ page }) => {
  await page.goto("/tasks/00000000-0000-4000-8007-000000000014/disagreements");
  await page.locator('[data-slot="type-badge"]').first().waitFor({ timeout: 20_000 });
  await expect(badges(page).first()).toHaveAttribute("data-colour", /^#[0-9a-f]{6}$/);
});

async function scoreEvery(page: Page, score: number) {
  await page.addInitScript((shown) => {
    const original = window.fetch.bind(window);
    window.fetch = async (input, init) => {
      const url = input instanceof Request ? input.url : String(input);
      const response = await original(input, init);
      if (!response.ok || !/\/objects$/.test(new URL(url, location.href).pathname)) return response;
      const body = (await response.clone().json()) as { objects?: object[] };
      if (!Array.isArray(body.objects)) return response;
      const objects = body.objects.map((item) => ({ ...item, score: shown, probabilities: null }));
      return new Response(JSON.stringify({ ...body, objects }), {
        status: response.status,
        headers: response.headers,
      });
    };
  }, score);
}

const chooseConfidence = (page: Page, value: string) =>
  page.addInitScript(
    (confidence) =>
      window.localStorage.setItem(
        "parfocal.device-settings",
        JSON.stringify({ "display.confidence": confidence }),
      ),
    value,
  );

const answer = (page: Page) =>
  page.locator('[data-part="ai"]').first().locator('[data-slot="ai-answer"]');

for (const score of [0.98, 1]) {
  test(`a score of ${score * 100}% is told apart from hidden certainty in every setting`, async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await scoreEvery(page, score);
    for (const [value, form] of [
      ["number", "number"],
      ["word", "number"],
      ["color", "color"],
    ] as const) {
      await chooseConfidence(page, value);
      await openCell(page, "C2", "guided");
      await expect(answer(page)).toHaveAttribute("data-certainty", form);
      const certainty = answer(page).locator('[data-slot="certainty"]');
      await expect(certainty).toBeVisible();
      await expect(certainty).toHaveAttribute("data-band", "confident");
      if (form === "number") await expect(certainty).toHaveText(`${score * 100}% sure`);
      else {
        await expect(certainty).toHaveAccessibleName("Confidence by colour: very sure");
        await expect(certainty.locator('[data-slot="certainty-mark"] path')).toBeVisible();
      }
    }
    await chooseConfidence(page, "hidden");
    await openCell(page, "C2", "guided");
    await expect(answer(page)).toHaveAttribute("data-certainty", "hidden");
    await expect(answer(page)).toHaveText("Immune");
  });
}

test("the AI's answer has its own place above the reviewer's decision", async ({ page }) => {
  await openCell(page, "C2", "guided");
  const parts = page.locator("[data-part]");
  await expect(parts.first()).toBeVisible();
  const order = await parts.evaluateAll((all) => all.map((item) => item.getAttribute("data-part")));
  expect(order.slice(0, 3)).toEqual(["where", "ai", "decision"]);
  await expect(page.locator('[data-part="decision"] [data-slot="ai-answer"]')).toHaveCount(0);
});

async function expectOneRow(page: Page, where: string) {
  const answers = page.locator('[data-slot="ai-answer"]');
  await expect(answers.first(), where).toBeVisible({ timeout: 30_000 });
  const found = await answers.evaluateAll((all) =>
    all
      .filter((item) => item.getClientRects().length > 0)
      .map((item) => {
        const badge = item.querySelector('[data-slot="type-badge"]');
        const certainty = item.querySelector('[data-slot="certainty"]');
        const box = item.getBoundingClientRect();
        const left = badge?.getBoundingClientRect();
        const right = certainty?.getBoundingClientRect();
        return {
          middles:
            left && right ? Math.abs((left.top + left.bottom - right.top - right.bottom) / 2) : 0,
          apart: left && right ? right.left - left.right : 8,
          inside:
            box.right <= (item.parentElement?.getBoundingClientRect().right ?? 0) + 1 &&
            (right?.right ?? 0) <= box.right + 1,
        };
      }),
  );
  expect(found.length, where).toBeGreaterThan(0);
  for (const row of found) {
    expect(row.middles, where).toBeLessThan(3);
    expect(row.apart, where).toBeGreaterThanOrEqual(8);
    expect(row.inside, where).toBe(true);
  }
}

for (const width of [1024, 1280, 1440]) {
  test(`the type and the certainty share one row at ${width} px`, async ({ page }) => {
    test.setTimeout(150_000);
    await page.setViewportSize({ width, height: 720 });
    await page.goto(`/tasks/${rt14}/disagreements?stage=open`);
    await expectOneRow(page, "queue");
    await page.goto(`/tasks/${rt14}/adjudicate?stage=sent`);
    await expectOneRow(page, "adjudicator");
    await openCell(page, "C3", "guided");
    await expectOneRow(page, "guided card");
    await openCell(page, "C2");
    await expectOneRow(page, "objects tab");
    await page.goto(guidedCell);
    await expectOneRow(page, "guided review");
    await page.goto(`/tasks/${rt14}/cells?slide=${a1}&scene=grid`);
    await expectOneRow(page, "cells on the slide");
    await page.goto(`${newTask}?scene=check`);
    await page.getByRole("radio", { name: /^Agree with the AI/ }).click();
    await page.getByRole("button", { name: "Preview", exact: true }).click();
    await expectOneRow(page, "question preview");
  });
}
