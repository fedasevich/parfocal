import type { MyAdjudicationTask } from "@parfocal/api-client";
import { expect, type Page, test } from "./a11y.ts";

const url = "/tasks/00000000-0000-4000-8007-000000000014/adjudicate?stage=sent";

async function withAnswers(page: Page, given: [string, string][]) {
  await page.addInitScript((answers) => {
    const send = window.fetch.bind(window);
    window.fetch = async (input, init) => {
      const response = await send(input, init);
      const target = input instanceof Request ? input.url : String(input);
      if (!target.endsWith("/adjudication")) return response;
      const body = (await response.json()) as MyAdjudicationTask;
      const reviewers = answers.map(([reviewer, raw]) => ({
        reviewer,
        raw,
        reason: null,
        note: null,
      }));
      return Response.json({
        ...body,
        objects: body.objects.map((object) => ({ ...object, reviewers })),
      });
    };
  }, given);
  await page.goto(url);
}

const cases: { name: string; given: [string, string][]; why: string }[] = [
  {
    name: "one answer",
    given: [["A", "disagree"]],
    why: "Answers of the reviewers: 0 agree, 1 disagree, 0 not sure",
  },
  {
    name: "two answers",
    given: [
      ["A", "agree"],
      ["B", "disagree"],
    ],
    why: "One reviewer agrees with the AI, the other disagrees with the AI",
  },
  {
    name: "three answers",
    given: [
      ["A", "agree"],
      ["B", "disagree"],
      ["C", "agree"],
    ],
    why: "Answers of the reviewers: 2 agree, 1 disagree, 0 not sure",
  },
  {
    name: "two answers after the first reviewer handed over",
    given: [
      ["B", "disagree"],
      ["C", "agree"],
    ],
    why: "One reviewer disagrees with the AI, the other agrees with the AI",
  },
];

for (const { name, given, why } of cases) {
  test(`the adjudicator sees ${name} and decides by key`, async ({ page }) => {
    await withAnswers(page, given);
    await expect(page.getByText(why)).toBeVisible({ timeout: 45_000 });
    await expect(page.getByText(/^Reviewer [A-Z]$/)).toHaveText(
      given.map(([letter]) => `Reviewer ${letter}`),
    );
    await expect(page.getByText("0 of 3 decided").first()).toBeVisible();
    await page.keyboard.press("k");
    await expect(page.getByText("1 of 3 decided").first()).toBeVisible();
  });
}
