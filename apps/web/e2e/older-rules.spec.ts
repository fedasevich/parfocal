import type { Evaluation, EvaluationVersionEntry } from "@parfocal/api-client";
import { expect, type Page, test } from "./a11y.ts";

const evaluation = "/tasks/00000000-0000-4000-8007-000000000014/evaluation";

const signedBy = (page: Page, rules: number) =>
  page.addInitScript((own) => {
    const plain = window.fetch.bind(window);
    window.fetch = async (input, init) => {
      const url = input instanceof Request ? input.url : String(input);
      const answer = await plain(input, init);
      if (url.endsWith("/evaluation")) {
        const body = (await answer.json()) as Evaluation;
        return Response.json({ ...body, rules: own });
      }
      if (url.endsWith("/evaluation-versions")) {
        const body = (await answer.json()) as EvaluationVersionEntry[];
        return Response.json(body.map((entry) => ({ ...entry, newest_rules: 4 })));
      }
      return answer;
    };
  }, rules);

test("an owner reads that a signed task follows older rules and how to count again", async ({
  page,
}) => {
  await signedBy(page, 1);
  await page.goto(`${evaluation}?as=DH`);
  const note = page.getByTestId("older-rules");
  await expect(note).toContainText("follow counting rules 1, and the rules are now 4");
  await expect(note).toContainText("Version 1 stays as it is.");
  await note.getByRole("button", { name: "start Evaluation v2" }).click();
  await expect(page).toHaveURL(/\/sign-off/);
  await expect(page.getByRole("dialog")).toContainText("v2");
});

test("a task signed by the current rules has no note", async ({ page }) => {
  await signedBy(page, 4);
  await page.goto(`${evaluation}?as=DH`);
  await expect(page.getByText(/Evaluation v1 · signed/).first()).toBeVisible();
  await expect(page.getByTestId("older-rules")).toHaveCount(0);
});

test("a person who may not start a version sees no note", async ({ page }) => {
  await signedBy(page, 1);
  await page.goto(`${evaluation}?as=LM`);
  await expect(page.getByText(/Evaluation v1 · signed/).first()).toBeVisible();
  await expect(page.getByTestId("older-rules")).toHaveCount(0);
});
