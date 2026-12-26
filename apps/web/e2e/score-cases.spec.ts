import { expect, test } from "./a11y.ts";
import { answerScores, scoreCases, scoresPage } from "./score-cases.ts";

for (const [name, found] of Object.entries(scoreCases))
  test(`the screen says what the paper says: ${name}`, async ({ page }) => {
    await answerScores(page, found);
    await page.goto(scoresPage);
    const sheet = page.locator("article").filter({ hasText: "How far to trust the AI's score" });
    await expect(sheet.first()).toBeVisible();
    for (const line of found.lines) await expect(sheet.first()).toContainText(line);
    const drawn = found.scores.overall.filter((group) => group.kept_right.length).length;
    await expect(page.locator('[data-slot="score-picture"]')).toHaveCount(drawn);
    await expect(page.getByText("Precision is the share of what is kept")).toHaveCount(
      drawn ? 1 : 0,
    );
    if (drawn)
      for (const line of found.covered.filter(Boolean))
        await expect(sheet.first()).toContainText(line);
    const crossing = await page.locator('[data-slot="score-picture"]').evaluateAll((pictures) =>
      pictures.flatMap((picture) => {
        const frame = picture.getBoundingClientRect();
        const words = [...picture.querySelectorAll("text")].map((text) => ({
          said: text.textContent ?? "",
          box: text.getBoundingClientRect(),
        }));
        const cut = words.filter(
          ({ box }) =>
            box.left < frame.left - 1 || box.right > frame.right + 1 || box.top < frame.top - 1,
        );
        const touching = words.filter(({ box }, at) =>
          words
            .slice(at + 1)
            .some(
              (other) =>
                box.left < other.box.right - 1 &&
                other.box.left < box.right - 1 &&
                box.top < other.box.bottom - 3 &&
                other.box.top < box.bottom - 3,
            ),
        );
        return [...cut, ...touching].map((word) => word.said);
      }),
    );
    expect(crossing).toEqual([]);
  });

test("a band without a judged object and a share just below all say so", async ({ page }) => {
  const found = scoreCases["almost-all"];
  if (!found) throw new Error("The case is missing");
  await answerScores(page, found);
  await page.goto(scoresPage);
  await expect(page.getByRole("row", { name: /^Below 0.40 0 0 None judged/ })).toBeVisible();
  await expect(page.locator('[data-slot="ai-scores"]')).toContainText("over 99% are right");
});

test("on a phone the sentence and the tables fit the screen", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const found = scoreCases["regions-and-cells"];
  if (!found) throw new Error("The case is missing");
  await answerScores(page, found);
  await page.goto(scoresPage);
  const block = page.locator('[data-slot="ai-scores"]');
  await expect(block).toBeVisible();
  const outside = await block.locator("p, table").evaluateAll((parts) => {
    const seen = parts[0]?.closest<HTMLElement>(".overflow-auto.rounded-zone")?.clientWidth ?? 0;
    const start = parts[0]?.closest(".overflow-auto.rounded-zone")?.getBoundingClientRect().left;
    return parts
      .filter((part) => part.getBoundingClientRect().right > (start ?? 0) + seen + 1)
      .map((part) => part.textContent);
  });
  expect(outside).toEqual([]);
});
