import { expect, type Page, test } from "./a11y.ts";

const p07 = "00000000-0000-4000-8003-000000000007";
const rt14 = "00000000-0000-4000-8007-000000000014";
const cellsSlide = "00000000-0000-4000-8005-000000000008";

test.use({ viewport: { width: 1440, height: 900 } });

async function watchOrderAndHalo(page: Page) {
  await page.addInitScript(() => {
    const events: string[] = [];
    let haloAdds = 0;
    (
      window as unknown as {
        __submitLog?: { events: string[]; haloAdds: () => number; holdWrites: boolean };
      }
    ).__submitLog = {
      events,
      haloAdds: () => haloAdds,
      holdWrites: false,
    };

    const observer = new MutationObserver((records) => {
      for (const record of records) {
        if (
          record.target instanceof HTMLElement &&
          record.target.dataset["testid"] === "top-submit" &&
          record.target.classList.contains("pf-submit-halo") &&
          !(record.oldValue ?? "").split(/\s+/).includes("pf-submit-halo")
        ) {
          haloAdds += 1;
        }
      }
    });
    const attach = () => {
      if (document.body) {
        observer.observe(document.body, {
          subtree: true,
          attributes: true,
          attributeFilter: ["class"],
          attributeOldValue: true,
        });
      }
    };
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", attach, { once: true });
    } else {
      attach();
    }

    const real = window.fetch.bind(window);
    window.fetch = async (input, init) => {
      const url = input instanceof Request ? input.url : String(input);
      const method = (
        input instanceof Request ? input.method : (init?.method ?? "GET")
      ).toUpperCase();
      const path = new URL(url, window.location.href).pathname;
      const log = (window as unknown as { __submitLog: { events: string[]; holdWrites: boolean } })
        .__submitLog;
      if (
        log.holdWrites &&
        ((method === "PUT" && /\/decisions\/[^/]+$/.test(path)) ||
          (method === "POST" && path.endsWith("/decisions/batch")) ||
          (method === "PUT" && path.endsWith("/opinion")))
      ) {
        const tag = path.endsWith("/opinion") ? "opinion" : "decision";
        log.events.push(`${tag}:start`);
        await new Promise((resolve) => setTimeout(resolve, 700));
        const response = await real(input, init);
        log.events.push(`${tag}:done`);
        return response;
      }
      if (method === "POST" && path.endsWith("/submit")) {
        log.events.push("submit:start");
        const response = await real(input, init);
        log.events.push("submit:done");
        return response;
      }
      return real(input, init);
    };
  });
}

async function openCellsSlide(page: Page, extra = "") {
  await page.goto(`/projects/${p07}/slides/${cellsSlide}?task=${rt14}&mode=cells${extra}`);
  await expect(page.getByTestId("slide-stage")).toHaveAttribute("data-state", "ready", {
    timeout: 30_000,
  });
}

test("marking the last object enables Submit at once with a one-shot halo, opens the dialog, waits for saves and submits", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await watchOrderAndHalo(page);
  await openCellsSlide(page, "&answers=none");

  const submit = page.getByTestId("top-submit");
  await expect(submit).toBeVisible();
  await expect(submit).toBeDisabled();
  await expect(submit).toHaveAccessibleDescription("3 objects are still open.");

  await page.evaluate(() => {
    (window as unknown as { __submitLog: { holdWrites: boolean } }).__submitLog.holdWrites = true;
  });

  const grid = page.getByTestId("stage-cells-grid");
  await grid.getByRole("button", { name: /Agree with the rest/ }).click();
  await grid.getByRole("button", { name: /Agree with 3/ }).click();

  await expect(submit).toBeEnabled({ timeout: 200 });
  const eventsRightAfterClick = await page.evaluate(
    () => (window as unknown as { __submitLog: { events: string[] } }).__submitLog.events,
  );
  expect(eventsRightAfterClick).not.toContain("decision:done");
  await expect
    .poll(() =>
      page.evaluate(() =>
        (window as unknown as { __submitLog: { haloAdds: () => number } }).__submitLog.haloAdds(),
      ),
    )
    .toBe(1);

  await submit.click();
  const dialog = page.getByTestId("submit-dialog");
  await expect(dialog).toBeVisible();
  const confirm = dialog.getByTestId("dialog-submit");
  await expect(confirm).toBeDisabled();

  const firstRadio = dialog.locator('[data-question="acceptable"]').getByRole("radio").first();
  await expect(firstRadio).toBeFocused();

  await page.keyboard.press("4");
  await expect(
    dialog.locator('[data-question="acceptable"]').getByRole("radio", { name: "4 good" }),
  ).toBeChecked();
  await expect(dialog).toBeVisible();
  await expect(confirm).toBeEnabled();

  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(submit).toBeFocused();

  await submit.click();
  await expect(dialog).toBeVisible();
  await expect(
    dialog.locator('[data-question="acceptable"]').getByRole("radio", { name: "4 good" }),
  ).toBeChecked();
  await expect(confirm).toBeFocused();

  await dialog.getByRole("button", { name: "Boundaries", exact: true }).click();
  await confirm.click();
  await expect(confirm).toHaveAttribute("aria-busy", "true");
  await page.keyboard.press("Escape");
  await expect(dialog).toBeVisible();

  await expect(page.getByRole("dialog", { name: /submitted/ })).toBeVisible({ timeout: 15_000 });
  await expect(dialog).toHaveCount(0);
  await expect(submit).toHaveAttribute("data-submitted", "true");

  const finalEvents = await page.evaluate(
    () => (window as unknown as { __submitLog: { events: string[] } }).__submitLog.events,
  );
  const submitStart = finalEvents.indexOf("submit:start");
  expect(submitStart).toBeGreaterThan(-1);
  expect(finalEvents.lastIndexOf("decision:done")).toBeLessThan(submitStart);
  expect(finalEvents.lastIndexOf("opinion:done")).toBeLessThan(submitStart);
  expect(
    await page.evaluate(() =>
      (window as unknown as { __submitLog: { haloAdds: () => number } }).__submitLog.haloAdds(),
    ),
  ).toBe(1);
});

test("under reduced motion the halo class never appears when the last object closes", async ({
  page,
}) => {
  test.setTimeout(90_000);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await watchOrderAndHalo(page);
  await openCellsSlide(page);

  const grid = page.getByTestId("stage-cells-grid");
  await grid.getByRole("button", { name: /Agree with the rest/ }).click();
  await grid.getByRole("button", { name: /Agree with 3/ }).click();

  const submit = page.getByTestId("top-submit");
  await expect(submit).toBeEnabled();
  await expect(submit).not.toHaveClass(/pf-submit-halo/);
  expect(
    await page.evaluate(() =>
      (window as unknown as { __submitLog: { haloAdds: () => number } }).__submitLog.haloAdds(),
    ),
  ).toBe(0);
});

test("with data-motion reduced the halo class never appears", async ({ page }) => {
  test.setTimeout(90_000);
  await watchOrderAndHalo(page);
  await openCellsSlide(page);
  await page.evaluate(() => {
    document.documentElement.setAttribute("data-motion", "reduced");
  });

  const grid = page.getByTestId("stage-cells-grid");
  await grid.getByRole("button", { name: /Agree with the rest/ }).click();
  await grid.getByRole("button", { name: /Agree with 3/ }).click();

  const submit = page.getByTestId("top-submit");
  await expect(submit).toBeEnabled();
  await expect(submit).not.toHaveClass(/pf-submit-halo/);
  expect(
    await page.evaluate(() =>
      (window as unknown as { __submitLog: { haloAdds: () => number } }).__submitLog.haloAdds(),
    ),
  ).toBe(0);
});

test("marking the last cell one by one enables Submit before its save finishes and Cmd or Ctrl+Enter submits from the comment field", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await watchOrderAndHalo(page);
  await openCellsSlide(page, "&answers=none");

  const grid = page.getByTestId("stage-cells-grid");
  const typeBar = page.getByTestId("cell-type-bar");
  const submit = page.getByTestId("top-submit");

  await page.getByRole("button", { name: /, the first open object$/ }).click();
  await expect(typeBar).toBeVisible();
  await page.evaluate(() => {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    (window as unknown as { __submitLog: { holdWrites: boolean } }).__submitLog.holdWrites = true;
  });

  for (let step = 0; step < 3; step += 1) {
    await page.keyboard.press("k");
  }

  await expect(submit).toBeEnabled({ timeout: 200 });
  const eventsRightAfter = await page.evaluate(
    () => (window as unknown as { __submitLog: { events: string[] } }).__submitLog.events,
  );
  expect(eventsRightAfter).not.toContain("decision:done");

  await submit.click();
  const dialog = page.getByTestId("submit-dialog");
  await expect(dialog).toBeVisible();
  await page.keyboard.press("5");
  const comment = dialog.getByRole("textbox", { name: "Comment" });
  await comment.click();
  await comment.fill("Looks clean");
  await page.keyboard.press("Enter");
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Control+Enter");
  await expect(page.getByRole("dialog", { name: /submitted/ })).toBeVisible({ timeout: 15_000 });
  await expect(submit).toHaveAttribute("data-submitted", "true");
  await expect(grid).toBeVisible();
});

test("one object on a slide reads as one object in the submit window", async ({ page }) => {
  await page.addInitScript(() => {
    const original = window.fetch.bind(window);
    window.fetch = async (input, init) => {
      const url = input instanceof Request ? input.url : String(input);
      const response = await original(input, init);
      if (!response.ok || !/\/slides\/[^/]+\/objects$/.test(new URL(url, location.href).pathname)) {
        return response;
      }
      const body = (await response.clone().json()) as { objects?: object[] };
      if (body.objects === undefined) return response;
      return new Response(JSON.stringify({ ...body, objects: body.objects.slice(0, 1) }), {
        status: response.status,
        headers: response.headers,
      });
    };
  });
  await page.goto(
    "/projects/00000000-0000-4000-8003-000000000007/slides/00000000-0000-4000-8005-000000000001?task=00000000-0000-4000-8007-000000000014&mode=review&answers=none",
  );
  await expect(page.getByTestId("stage-review-objects")).toHaveAttribute("data-ready", "true", {
    timeout: 25_000,
  });
  await page.getByTestId("top-submit").click();
  await expect(page.getByTestId("submit-dialog")).toContainText(/\b1 object checked: /);
});
