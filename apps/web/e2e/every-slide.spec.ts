import { expect, type Page, test } from "./a11y.ts";

const p07 = "00000000-0000-4000-8003-000000000007";
const rt14 = "00000000-0000-4000-8007-000000000014";
const slide = (at: number) => `00000000-0000-4000-8005-00000000000${at}`;

const holdLaterPages = (page: Page) =>
  page.addInitScript(() => {
    const real = window.fetch.bind(window);
    const released = new Promise<void>((resolve) => {
      Object.assign(window, { releaseLaterPages: resolve });
    });
    window.fetch = async (input, init) => {
      const url = new URL(input instanceof Request ? input.url : String(input), location.href);
      if (url.pathname.endsWith("/api/me/slides") && url.searchParams.has("cursor")) {
        await released;
      }
      return real(input, init);
    };
  });

const releaseLaterPages = (page: Page) =>
  page.evaluate(() => (window as unknown as { releaseLaterPages: () => void }).releaseLaterPages());

test.describe.configure({ timeout: 90_000 });

test("the Slides tab of a project lists every slide and selects them all", async ({ page }) => {
  await holdLaterPages(page);
  await page.goto(`/projects/${p07}?tab=slides&bulk=230`);
  const rows = page.getByTestId("slide-row");
  const all = page.getByTestId("select-all-slides");
  await expect(rows.first()).toBeVisible();
  await expect(rows.filter({ hasText: "bulk_00230" })).toHaveCount(0);
  await expect(all).toBeDisabled();

  await releaseLaterPages(page);
  await expect(rows.filter({ hasText: "bulk_00230" })).toHaveCount(1);
  const shown = await rows.count();
  expect(shown).toBeGreaterThanOrEqual(230);
  await all.click();
  await expect(page.getByTestId("slide-selection-count")).toHaveText(`${shown} slides selected`);

  const started = Date.now();
  await page
    .getByRole("searchbox", { name: "Filter by slide, file or folder" })
    .pressSequentially("bulk_00230");
  await expect(rows).toHaveCount(1);
  expect(Date.now() - started).toBeLessThan(10_000);
});

test("All slides in My work lists every slide and counts them once they are all here", async ({
  page,
}) => {
  await holdLaterPages(page);
  await page.goto("/my-work?tab=all&bulk=230");
  const table = page.getByRole("table", { name: "All slides" });
  const tab = page.getByRole("tab", { name: /All slides/ });
  await expect(table.locator("tbody tr[data-index]").first()).toBeVisible();
  await expect(tab).toHaveText("All slides");

  await releaseLaterPages(page);
  await expect(table).toHaveAttribute("aria-rowcount", "238");
  await expect(tab).toContainText("237");
});

test("a new annotate task can pick a slide past the first page", async ({ page }) => {
  await holdLaterPages(page);
  await page.goto(`/projects/${p07}/tasks/new-annotate?bulk=230`);
  await page.getByRole("button", { name: "Slides", exact: true }).click();
  const last = page.getByRole("checkbox", { name: /bulk_00230/ });
  await expect(page.getByRole("checkbox", { name: /bulk_00001/ })).toBeVisible();
  await expect(last).toHaveCount(0);

  await releaseLaterPages(page);
  await last.check();
  await expect(last).toBeChecked();
});

test("the slide list of the review top bar knows a slide past the first page", async ({ page }) => {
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
        const newer = Array.from({ length: 200 }, (_, at) => ({
          ...body.slides[0],
          id: `10000000-0000-4000-8005-${String(at).padStart(12, "0")}`,
          label: `Newer ${at}`,
        }));
        return Response.json(
          second ? { slides: older, next_cursor: null } : { slides: newer, next_cursor: "older" },
        );
      };
    },
    { task: rt14, submitted: slide(2) },
  );
  await page.goto(`/projects/${p07}/slides/${slide(1)}/annotate?task=${rt14}`);
  await page.getByTestId("slide-picker").click();
  const row = page.locator('[data-slot="slide-row"]').filter({ hasText: "A2" }).first();
  await expect(row).toContainText("Submitted");
});
