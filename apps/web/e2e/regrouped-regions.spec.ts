import type { DisagreementQueue } from "@parfocal/api-client";
import { expect, type Page, test } from "./a11y.ts";

const queue = "/tasks/00000000-0000-4000-8007-000000000014/disagreements?stage=open";

const regroup = (page: Page, made: { merged_with: string[]; parts: number }) =>
  page.addInitScript((change) => {
    const plain = window.fetch.bind(window);
    window.fetch = async (input, init) => {
      const url = input instanceof Request ? input.url : String(input);
      const answer = await plain(input, init);
      if (!url.endsWith("/disagreement-queue")) return answer;
      const body = (await answer.json()) as DisagreementQueue;
      body.rows = body.rows
        .filter((row) => row.object === "T5")
        .map((row) => {
          const user_id = row.answers[0]?.user_id ?? "";
          return {
            ...row,
            outlines: (row.outlines ?? []).filter(
              (item) => !change.parts && item.user_id === user_id,
            ),
            regrouped: [{ user_id, ...change }],
          };
        });
      return Response.json(body, { status: answer.status });
    };
  }, made);

test("the queue says who merged a region and can keep the regions apart", async ({ page }) => {
  await regroup(page, { merged_with: ["T6"], parts: 0 });
  await page.goto(queue);
  await expect(page.getByTestId("regrouped")).toContainText(/merged T5 with T6\./);
  await expect(page.getByTestId("regrouped")).toContainText("To keep the regions apart");
  const sent: unknown[] = [];
  page.on("request", (request) => {
    if (request.url().endsWith("/T5/outline")) sent.push(request.postDataJSON());
  });
  await page.getByRole("button", { name: "Use the AI's outline" }).click();
  await expect.poll(() => sent).toEqual([{ ai: true }]);
  await expect(page.getByText(/Regions of .*T5 are kept apart/)).toBeVisible();
});

test("the queue says that a split is not settled", async ({ page }) => {
  await regroup(page, { merged_with: [], parts: 2 });
  await page.goto(queue);
  await expect(page.getByTestId("regrouped")).toContainText(/split T5 into 2 parts\./);
  await expect(page.getByTestId("regrouped")).toContainText("keep T5 whole");
  await expect(page.getByRole("button", { name: "Use the AI's outline" })).toHaveCount(0);
});
