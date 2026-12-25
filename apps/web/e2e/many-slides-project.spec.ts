import { expect, test } from "./a11y.ts";

const p07 = "00000000-0000-4000-8003-000000000007";
const rt14 = "00000000-0000-4000-8007-000000000014";
const slide = (at: number) => `00000000-0000-4000-8005-00000000000${at}`;

test("a slide past the first 200 keeps its name and its submitted state", async ({ page }) => {
  test.setTimeout(60_000);
  await page.addInitScript(
    ({ task, submitted }) => {
      const real = window.fetch.bind(window);
      window.fetch = async (input, init) => {
        const url = new URL(input instanceof Request ? input.url : String(input), location.href);
        const inProject =
          url.pathname.endsWith("/api/me/slides") && url.searchParams.has("project_id");
        if (!inProject) return real(input, init);
        const second = url.searchParams.get("cursor") === "older";
        url.searchParams.delete("cursor");
        const answer = await real(url.toString(), init);
        const body = (await answer.json()) as { slides: { id: string; label: string }[] };
        const me = (await (await real("/api/me")).json()) as { user_id: string };
        const older = body.slides.map((row) =>
          row.id === submitted
            ? { ...row, reviews: [{ task_id: task, user_id: me.user_id, state: "submitted" }] }
            : row,
        );
        const newer = Array.from(
          { length: Number(url.searchParams.get("limit") ?? 50) },
          (_, at) => ({
            ...body.slides[0],
            id: `10000000-0000-4000-8005-${String(at).padStart(12, "0")}`,
            label: `Newer ${at}`,
          }),
        );
        return Response.json(
          second ? { slides: older, next_cursor: null } : { slides: newer, next_cursor: "older" },
        );
      };
    },
    { task: rt14, submitted: slide(2) },
  );
  await page.goto(`/projects/${p07}/slides/${slide(1)}?task=${rt14}&mode=review`);
  await expect(page.getByTestId("slide-stage")).toHaveAttribute("data-state", "ready", {
    timeout: 25_000,
  });
  await page.getByTestId("slide-picker").click();
  const row = page.locator('[data-slot="slide-row"]').filter({ hasText: "A2" }).first();
  await expect(row).toContainText("Submitted");
  await page.keyboard.press("Escape");
  await page.getByTestId("progress-trigger").click();
  await expect(page.getByRole("dialog", { name: "Review progress" })).toContainText(
    /1 of \d+ submitted/,
  );
});
