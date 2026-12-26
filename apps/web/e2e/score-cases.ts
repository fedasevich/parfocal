import { readFileSync } from "node:fs";
import type { Page } from "@playwright/test";

type Scores = { overall: { kept_right: number[] }[] };
export type ScoreCase = { cutoff: number; scores: Scores; lines: string[]; covered: string[] };

export const scoreCases = JSON.parse(
  readFileSync(
    new URL("../../../packages/test-fixtures/score-cases.json", import.meta.url),
    "utf8",
  ),
) as Record<string, ScoreCase>;

export const scoresPage = "/tasks/00000000-0000-4000-8007-000000000014/evaluation?scene=draft";

export async function answerScores(page: Page, { cutoff, scores }: ScoreCase) {
  await page.addInitScript(
    (given) => {
      const real = window.fetch;
      window.fetch = async (input, init) => {
        const url = new URL(input instanceof Request ? input.url : String(input), location.href);
        const response = await real(input, init);
        if (url.pathname.endsWith("/evaluation") && url.pathname.startsWith("/api/"))
          return Response.json({ ...((await response.json()) as object), scores: given.scores });
        if (url.pathname.endsWith("/report-layout") && (init?.method ?? "GET") === "GET") {
          const layout = (await response.json()) as Record<string, unknown>;
          const block = {
            kind: "ai-scores",
            title: "How far to trust the AI's score",
            cutoff: given.cutoff,
          };
          return Response.json({ ...layout, blocks: [block] });
        }
        return response;
      };
    },
    { cutoff, scores },
  );
}
