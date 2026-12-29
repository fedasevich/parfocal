import { expect, type Page, test } from "./a11y.ts";

const p07 = "00000000-0000-4000-8003-000000000007";
const a1 = "00000000-0000-4000-8005-000000000001";
const cellsSlide = "00000000-0000-4000-8005-000000000008";
const rt14 = "00000000-0000-4000-8007-000000000014";
const rt17 = "00000000-0000-4000-8007-000000000017";

test.use({ viewport: { width: 1440, height: 1000 } });

declare global {
  interface Window {
    failOpinion?: boolean;
    failAdded?: boolean;
  }
}

async function failable(page: Page) {
  await page.addInitScript(() => {
    const real = window.fetch.bind(window);
    window.fetch = (input, init) => {
      const url = input instanceof Request ? input.url : String(input);
      const method = (
        init?.method ?? (input instanceof Request ? input.method : "GET")
      ).toUpperCase();
      const opinion = window.failOpinion && method === "PUT" && url.endsWith("/opinion");
      const added = window.failAdded && method === "POST" && url.endsWith("/added");
      if (opinion || added) return Promise.reject(new TypeError("Failed to fetch"));
      return real(input, init);
    };
  });
}

const fail = (page: Page, what: "failOpinion" | "failAdded", on: boolean) =>
  page.evaluate(
    ([name, value]) => {
      window[name] = value;
    },
    [what, on] as const,
  );

const warnsOnLeave = (page: Page) =>
  page.evaluate(() => {
    const event = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(event);
    return event.defaultPrevented;
  });

const firstReadOf = (page: Page) =>
  page.evaluate(
    async ([task, slide]) => {
      const response = await fetch(`/api/review-tasks/${task}/slides/${slide}/first-read`);
      return { status: response.status, body: (await response.json()) as unknown };
    },
    [rt17, a1] as const,
  );

async function openFirstRead(page: Page) {
  await failable(page);
  await page.goto(`/projects/${p07}/slides/${a1}?task=${rt17}&mode=guided`);
  await expect(page.getByTestId("first-read-panel")).toBeVisible({ timeout: 60_000 });
}

async function openDialog(page: Page) {
  await failable(page);
  await page.goto(`/projects/${p07}/slides/${cellsSlide}?task=${rt14}&mode=cells&answers=none`);
  await expect(page.getByTestId("slide-stage")).toHaveAttribute("data-state", "ready", {
    timeout: 20_000,
  });
  const grid = page.getByTestId("stage-cells-grid");
  await grid.getByRole("button", { name: /Agree with the rest/ }).click();
  await grid.getByRole("button", { name: /Agree with 3/ }).click();
  await page.getByTestId("top-submit").click();
  const dialog = page.getByTestId("submit-dialog");
  await expect(dialog).toBeVisible();
  return dialog;
}

test("a first read is not recorded while an answer is not saved", async ({ page }) => {
  test.setTimeout(120_000);
  await openFirstRead(page);
  await fail(page, "failOpinion", true);
  await page.getByRole("button", { name: "Tumor present" }).click();
  const panel = page.getByTestId("first-read-panel");
  await expect.soft(panel.getByTestId("answers-not-saved")).toBeVisible({ timeout: 3_000 });
  expect.soft(await warnsOnLeave(page)).toBe(true);

  await page.getByRole("button", { name: "Record my first read" }).click();
  await expect.soft(panel.getByTestId("first-read-stopped")).toContainText("not saved", {
    timeout: 3_000,
  });
  expect((await firstReadOf(page)).status).toBe(404);

  await fail(page, "failOpinion", false);
  await page.getByRole("button", { name: "Record my first read" }).click();
  await expect(panel).toHaveCount(0);
  const recorded = (await firstReadOf(page)).body as { answers: Record<string, unknown> };
  expect(recorded.answers["findings"]).toBe("Tumor present");
});

test("a first read is not recorded while an added object is not saved", async ({ page }) => {
  test.setTimeout(120_000);
  await openFirstRead(page);
  await page.getByRole("button", { name: "Tumor present" }).click();
  await fail(page, "failAdded", true);
  await page.getByRole("button", { name: "Add an object" }).click();
  const stage = page.locator("[data-slot=slide-still]");
  const box = (await stage.boundingBox()) ?? { x: 0, y: 0, width: 0, height: 0 };
  for (const [x, y] of [
    [0.3, 0.3],
    [0.6, 0.32],
    [0.58, 0.6],
  ] as const) {
    await page.mouse.click(box.x + box.width * x, box.y + box.height * y);
  }
  await page.getByRole("button", { name: "Finish outline" }).click();
  const panel = page.getByTestId("first-read-panel");
  await expect.soft(panel.getByTestId("objects-not-saved")).toBeVisible({ timeout: 3_000 });
  expect.soft(await warnsOnLeave(page)).toBe(true);

  await page.getByRole("button", { name: "Record my first read" }).click();
  await expect.soft(panel.getByTestId("first-read-stopped")).toContainText("not saved", {
    timeout: 3_000,
  });
  expect((await firstReadOf(page)).status).toBe(404);

  await fail(page, "failAdded", false);
  const repeated = page.waitForRequest(
    (request) =>
      request.method() === "POST" && (request.postData() ?? "").includes('"kind":"region"'),
  );
  await panel.getByTestId("objects-not-saved").getByRole("button", { name: "Try again" }).click();
  expect((await repeated).postDataJSON()).toHaveProperty("client_id", expect.any(String));
  await expect(panel.getByTestId("objects-not-saved")).toHaveCount(0);
  await page.getByRole("button", { name: "Record my first read" }).click();
  await expect(panel).toHaveCount(0);
  const recorded = (await firstReadOf(page)).body as { added: unknown[] };
  expect(recorded.added).toHaveLength(1);
});

test("a failed answer says it is not saved, warns on leaving and can be tried again", async ({
  page,
}) => {
  test.setTimeout(90_000);
  const dialog = await openDialog(page);
  expect(await warnsOnLeave(page)).toBe(false);
  await fail(page, "failOpinion", true);
  await dialog.getByRole("radio", { name: "4 good" }).click();
  const notice = dialog.getByTestId("answers-not-saved");
  await expect(notice).toContainText("Some answers are not saved.");
  await expect(dialog.getByRole("radio", { name: "4 good" })).toBeChecked();
  expect(await warnsOnLeave(page)).toBe(true);

  await fail(page, "failOpinion", false);
  await notice.getByRole("button", { name: "Try again" }).click();
  await expect(notice).toHaveCount(0);
  await expect.poll(() => warnsOnLeave(page)).toBe(false);
});

test("a failed answer is sent again when the connection returns", async ({ page }) => {
  test.setTimeout(90_000);
  const dialog = await openDialog(page);
  await fail(page, "failOpinion", true);
  await dialog.getByRole("radio", { name: "4 good" }).click();
  await expect(dialog.getByTestId("answers-not-saved")).toBeVisible();
  await fail(page, "failOpinion", false);
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await expect(dialog.getByTestId("answers-not-saved")).toHaveCount(0);
});

test("after a change somewhere else the form shows what was loaded", async ({ page }) => {
  test.setTimeout(90_000);
  const dialog = await openDialog(page);
  const saved = page.waitForResponse(
    (response) => response.request().method() === "PUT" && response.url().endsWith("/opinion"),
  );
  await dialog.getByRole("radio", { name: "4 good" }).click();
  await saved;
  await page.evaluate(
    async ([task, slide]) => {
      await fetch(`/api/review-tasks/${task}/slides/${slide}/opinion`, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ answers: { acceptable: 2 } }),
      });
    },
    [rt14, cellsSlide] as const,
  );
  await dialog.getByRole("radio", { name: "5 sign as is" }).click();
  await expect(dialog.getByRole("radio", { name: "2 poor" })).toBeChecked();
  await expect(dialog.getByRole("radio", { name: "5 sign as is" })).not.toBeChecked();
});

test("the fake API refuses a first read without its required answers", async ({ page }) => {
  test.setTimeout(90_000);
  await openFirstRead(page);
  const refused = await page.evaluate(
    async ([task, slide]) => {
      const response = await fetch(`/api/review-tasks/${task}/slides/${slide}/first-read`, {
        method: "POST",
      });
      return { status: response.status, body: (await response.json()) as { code: string } };
    },
    [rt17, a1] as const,
  );
  expect(refused.status).toBe(409);
  expect(refused.body.code).toBe("review-not-done");
});

test("typing a comment keeps the cursor while answers come back", async ({ page }) => {
  test.setTimeout(90_000);
  const dialog = await openDialog(page);
  const comment = dialog.getByRole("textbox", { name: "Comment" });
  await comment.pressSequentially("abcd", { delay: 120 });
  await comment.press("ArrowLeft");
  await comment.press("ArrowLeft");
  await comment.pressSequentially("XYZ", { delay: 250 });
  await expect(comment).toHaveValue("abXYZcd");
  await expect(comment).toBeFocused();
});
