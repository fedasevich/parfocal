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
      const split = (user_id: string, index: number) => {
        const shape = body.rows.find((row) => row.object === "T5")?.outlines?.[0]?.outline ?? [];
        const xs = shape.filter((_, at) => at % 2 === 0);
        const ys = shape.filter((_, at) => at % 2 === 1);
        const [left, right] = [Math.min(...xs), Math.max(...xs)];
        const [top, bottom] = [Math.min(...ys), Math.max(...ys)];
        const cut = left + (right - left) * (index ? 0.3 : 0.6);
        const box = (from: number, to: number) => [from, top, to, top, to, bottom, from, bottom];
        return { user_id, outline: box(left, right), parts: [box(left, cut), box(cut, right)] };
      };
      body.rows = body.rows
        .filter((row) => row.object === "T5")
        .map((row) => {
          const user_id = row.answers[0]?.user_id ?? "";
          return {
            ...row,
            outlines: change.parts
              ? row.answers.slice(0, 2).map((answer, index) => split(answer.user_id, index))
              : (row.outlines ?? []).filter((item) => item.user_id === user_id),
            regrouped: (change.parts ? row.answers.slice(0, 2) : row.answers.slice(0, 1)).map(
              (answer) => ({ user_id: answer.user_id, ...change }),
            ),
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
  await expect(page.getByText(/Original outline settled for .*T5/)).toBeVisible();
});

test("the queue draws both splits of a region and settles one", async ({ page }) => {
  await regroup(page, { merged_with: [], parts: 2 });
  await page.goto(queue);
  await expect(page.getByTestId("regrouped")).toContainText(/split T5 into 2 parts\./);
  await expect(page.getByTestId("regrouped")).toContainText("To keep T5 whole");
  await expect(page.locator("[data-outlines]").first()).toHaveAttribute("data-outlines", "4");
  const sent: unknown[] = [];
  page.on("request", (request) => {
    if (request.url().endsWith("/T5/outline")) sent.push(request.postDataJSON());
  });
  const settle = page.getByTestId("outline-settle");
  await settle.getByRole("button", { name: "Use this outline" }).first().click();
  await expect.poll(() => sent).toEqual([{ from_user_id: expect.any(String) }]);
  await expect(settle).toHaveAttribute("data-settled", "picked");
  await expect(settle.getByRole("button", { name: "Settled" })).toHaveCount(1);
  await settle.getByRole("button", { name: "Use the AI's outline" }).click();
  await expect.poll(() => sent.at(-1)).toEqual({ ai: true });
});
