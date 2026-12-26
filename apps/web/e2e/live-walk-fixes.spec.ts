import { expect, type Page, test } from "./a11y.ts";
import { signInAs } from "./persona.ts";

const p07 = "00000000-0000-4000-8003-000000000007";

test.use({ viewport: { width: 1440, height: 900 } });

type Step = { ending: string; status?: number; body?: unknown; change?: Record<string, unknown> };

const answerWith = (page: Page, steps: Step[]) =>
  page.addInitScript((steps) => {
    const real = window.fetch.bind(window);
    window.fetch = async (input, init) => {
      const url = new URL(input instanceof Request ? input.url : String(input), location.href);
      const step = steps.find((item) => url.pathname.endsWith(item.ending));
      if (step === undefined) return real(input, init);
      if (step.status !== undefined) return Response.json(step.body, { status: step.status });
      const response = await real(input, init);
      return Response.json({ ...((await response.json()) as object), ...step.change });
    };
  }, steps);

const missing = { type: "about:blank", title: "Not found", status: 404, code: "not-found" };

test("a reviewer sees the assigned slides on the project page without the overview", async ({
  page,
}) => {
  await signInAs(page, "LM");
  await answerWith(page, [{ ending: `/projects/${p07}/overview`, status: 404, body: missing }]);
  await page.goto(`/projects/${p07}`);
  await expect(page.getByTestId("slide-row").first()).toBeVisible();
  await expect(page.getByRole("row", { name: /^Folder/ }).first()).toBeVisible();
  await expect(page.getByText("Slides could not load")).toHaveCount(0);
});

test("a result file that waits for an answer is named on the project page", async ({ page }) => {
  await signInAs(page, "DH");
  const upload = "00000000-0000-4000-8099-0000000000aa";
  await answerWith(page, [
    {
      ending: `/projects/${p07}/overview`,
      change: {
        import_failure: {
          upload_id: upload,
          file: "walk.json",
          slide_label: "A1",
          objects: 1,
          reason: "These classes are not in the project yet. Map them once.",
        },
      },
    },
    {
      ending: `/uploads/${upload}/status`,
      change: { status: "waiting", reason: "needs-choices", message: null },
    },
  ]);
  await page.goto(`/projects/${p07}`);
  const banner = page.getByTestId("waiting-import");
  await expect(banner).toContainText("walk.json waits for your answer");
  await banner.getByRole("button", { name: "Answer" }).click();
  await expect(page.getByRole("dialog", { name: "Finish the import of walk.json" })).toBeVisible();
});

test("a picked person who is not in the project joins it before the task is sent", async ({
  page,
}) => {
  await signInAs(page, "DH");
  const calls: string[] = [];
  page.on("request", (request) => {
    const path = new URL(request.url()).pathname;
    if (request.method() === "PUT" && path.includes("/members/")) calls.push("member");
    if (request.method() === "POST" && path.endsWith("/review-tasks")) calls.push("task");
  });
  await answerWith(page, [{ ending: `/api/projects/${p07}`, change: { members: [] } }]);
  await page.goto(`/projects/${p07}/tasks/new?scene=slides`);
  await page.getByRole("button", { name: "Next", exact: true }).click();
  await expect(page.getByTestId("joining-note")).toContainText("Sending the task adds them");
  for (const step of ["check", "how", "send"]) {
    await page.getByRole("button", { name: "Next", exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`step=${step}`));
  }
  await page.getByRole("button", { name: /^Create and notify/ }).click();
  await expect(page.getByRole("heading", { name: "RT-16 is out" })).toBeVisible();
  expect(calls).toEqual(["member", "member", "task"]);
});

test("a result file alone says how to add it to a slide in the project", async ({ page }) => {
  await signInAs(page, "DH");
  await page.goto(`/projects/${p07}/upload?flow=live`);
  await page
    .getByLabel("Choose slides or result files")
    .setInputFiles({ name: "walk.json", mimeType: "application/json", buffer: Buffer.from("{}") });
  const left = page.getByTestId("not-matched");
  await expect(left).toContainText("Is the slide already in the project?");
  await expect(left.getByRole("combobox")).toHaveCount(0);
});

test("admin and the project page fit a phone", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signInAs(page, "DH");
  await page.goto("/admin?section=overview");
  const sections = page.getByRole("navigation", { name: "Admin sections" });
  await expect(page.getByRole("heading", { name: "Overview" })).toBeVisible();
  await expect(sections).toHaveCount(0);
  await page.getByRole("button", { name: "Show the sidebar" }).click();
  await sections.getByRole("link", { name: "Audit log" }).click();
  await expect(page).toHaveURL(/section=audit/);
  await expect(sections).toHaveCount(0);
  await page.goto(`/projects/${p07}`);
  const task = await page.getByRole("button", { name: "New review task" }).boundingBox();
  expect((task?.x ?? 999) + (task?.width ?? 999)).toBeLessThanOrEqual(390);
});
