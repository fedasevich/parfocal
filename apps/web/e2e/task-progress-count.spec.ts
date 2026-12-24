import { expect, test } from "./a11y.ts";

const p07 = "00000000-0000-4000-8003-000000000007";
const rt14 = "00000000-0000-4000-8007-000000000014";
const second = "00000000-0000-4000-8005-000000000002";

test.use({ viewport: { width: 1440, height: 900 } });

test("the progress popover counts the slides that were submitted, not the ones passed", async ({
  page,
}) => {
  await page.goto(`/projects/${p07}/slides/${second}?task=${rt14}`);
  await expect(page.getByTestId("slide-stage")).toHaveAttribute("data-state", "ready", {
    timeout: 20_000,
  });
  const submitted = await page.evaluate(
    async ([project, task]) => {
      const me = (await (await fetch("/api/me")).json()) as { user_id: string };
      const answer = await fetch(`/api/me/slides?project_id=${project}&limit=200`);
      const { slides } = (await answer.json()) as {
        slides: { reviews: { task_id: string; user_id: string; state: string }[] }[];
      };
      return slides.filter((slide) => {
        const own = slide.reviews.find(
          (review) => review.task_id === task && review.user_id === me.user_id,
        );
        return own?.state === "submitted";
      }).length;
    },
    [p07, rt14] as const,
  );
  await page.getByTestId("progress-trigger").click();
  await expect(page.getByRole("dialog", { name: "Review progress" })).toContainText(
    new RegExp(`(^|\\D)${submitted} of \\d+ submitted`),
  );
});
