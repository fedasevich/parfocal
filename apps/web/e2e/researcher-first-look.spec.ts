import { expect, type Page, test } from "./a11y.ts";
import { signInAs } from "./persona.ts";

const p07 = "00000000-0000-4000-8003-000000000007";
const rt14 = "00000000-0000-4000-8007-000000000014";
const a1 = "00000000-0000-4000-8005-000000000001";
const tumor031 = "00000000-0000-4000-8005-000000000004";

test.use({ viewport: { width: 1440, height: 900 } });

test.beforeEach(({ page }) => signInAs(page, "DH"));

const changeAnswer = (page: Page, ending: string, change: Record<string, unknown>) =>
  page.addInitScript(
    ({ ending, change }) => {
      const real = window.fetch.bind(window);
      window.fetch = async (input, init) => {
        const response = await real(input, init);
        const url = new URL(input instanceof Request ? input.url : String(input), location.href);
        if (!url.pathname.endsWith(ending) || !response.ok) return response;
        return Response.json({ ...((await response.json()) as object), ...change });
      };
    },
    { ending, change },
  );

test("each of the worst objects names its slide and opens on that slide", async ({ page }) => {
  await page.goto(`/tasks/${rt14}/evaluation?scene=report`);
  const table = page.locator('[data-slot="report-objects-table"]');
  await expect(table.locator("thead th").nth(2)).toHaveText("Slide");
  const second = table.getByRole("row", { name: /^T2 A1 / });
  const first = table.getByRole("row", { name: /^T1 CMU-1-Small-Region-tumor_031\.svs / });
  await expect(second.getByRole("link")).toHaveAttribute("href", new RegExp(a1));
  await expect(first.getByRole("link")).toHaveAttribute("href", new RegExp(tumor031));
  await expect(table.getByText("Not sure", { exact: true })).toHaveCount(2);
});

test("a report signed by a service account says it is signed", async ({ page }) => {
  await changeAnswer(page, "/evaluation-report", { signed_by_user_id: null });
  await page.goto(`/tasks/${rt14}/evaluation?scene=report`);
  await expect(page.getByText(/^Signed on 15 Oct 2026 at/)).toBeVisible();
  await expect(page.getByText("Not signed yet.")).toHaveCount(0);
});

test("a job that is not in the list says so and closes back to the project", async ({ page }) => {
  await page.goto(`/projects/${p07}/jobs/00000000-0000-4000-8008-0000000000ff`);
  const dialog = page.getByRole("dialog", { name: "Job" });
  await expect(dialog).toContainText("not in your jobs list any more");
  await expect(dialog.getByRole("link", { name: "AI runs" })).toBeVisible();
  await dialog.getByRole("button", { name: "Close", exact: true }).last().click();
  await expect(page).toHaveURL(new RegExp(`/projects/${p07}(\\?|$)`));
});

test("a stopped upload is named on the upload page after a reload", async ({ page }) => {
  await page.addInitScript(
    ([key, projectId]) => {
      sessionStorage.setItem(
        key,
        JSON.stringify([
          { projectId, folderId: null, name: "tumor_100.tif", size: 2000, lastModified: 1 },
        ]),
      );
    },
    ["parfocal.uploads.interrupted", p07] as const,
  );
  await page.goto(`/projects/${p07}/upload?scene=progress&flow=live`);
  const note = page.getByTestId("stopped-upload");
  await expect(note).toContainText("An earlier upload stopped before 1 file finished");
  await expect(note).toContainText("tumor_100.tif");
});

test("the notes in the folder example are read whole", async ({ page }) => {
  await page.goto(`/projects/${p07}/upload`);
  const note = page.getByText("or in a folder named like the slide", { exact: true });
  await expect(note).toBeVisible();
  expect(await note.evaluate((box) => box.scrollWidth <= box.clientWidth)).toBe(true);
});

test("two quick presses create one project", async ({ page }) => {
  const sent: string[] = [];
  page.on("request", (request) => {
    const path = new URL(request.url()).pathname;
    if (request.method() === "POST" && path.endsWith("/projects")) sent.push(path);
  });
  await page.goto("/projects/new");
  const dialog = page.getByRole("dialog", { name: "New project" });
  await dialog.getByRole("textbox", { name: "Name" }).fill("Liver pilot");
  await dialog.getByRole("button", { name: /^Create and upload/ }).dblclick();
  await expect(page).toHaveURL(/\/upload/);
  expect(sent).toEqual(["/api/projects"]);
});

test("two quick presses send one review task", async ({ page }) => {
  const sent: string[] = [];
  page.on("request", (request) => {
    const path = new URL(request.url()).pathname;
    if (request.method() === "POST" && path.endsWith("/review-tasks")) sent.push(path);
  });
  await page.goto(`/projects/${p07}/tasks/new?step=kind`);
  for (const step of ["slides", "reviewers", "check", "how", "send"]) {
    await page.getByRole("button", { name: "Next", exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`step=${step}`));
  }
  await page.getByRole("button", { name: /^Create and notify/ }).dblclick();
  await expect(page.getByText("RT-16 is out")).toBeVisible();
  expect(sent).toHaveLength(1);
});

test("closing a dialog puts the focus back on the button that opened it", async ({ page }) => {
  await page.goto(`/projects/${p07}`);
  for (const [button, name] of [
    [page.getByTestId("new-folder"), "New folder"],
    [page.getByRole("button", { name: "New project" }), "New project"],
  ] as const) {
    await button.focus();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("dialog", { name })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(button).toBeFocused();
  }
});
