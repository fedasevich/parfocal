import AxeBuilder from "@axe-core/playwright";
import { expect, type Locator, type Page, test } from "./a11y.ts";

type Step = { path: RegExp; ring: string; alternative?: string };

const home = /^\/(\?|$)/;
const tour = (name: string) => `[data-tour="${name}"]`;

const sidebar: Step = { path: home, ring: tour("sidebar") };
const upload: Step = { path: /^\/projects\/[^/]+\/upload/, ring: tour("upload-drop") };
const project: Step = { path: /^\/projects\/[^/]+(\?|$)/, ring: tour("project-tabs") };
const newTask: Step = { path: /^\/projects\/[^/]+(\?|$)/, ring: tour("project-new-task") };
const queue: Step = {
  path: /^\/tasks\/[^/]+\/disagreements/,
  ring: '[data-slot="table-container"]',
};
const report: Step = { path: /^\/tasks\/[^/]+\/evaluation/, ring: '[data-slot="report-sheet"]' };
const myWork: Step = { path: /^\/my-work/, ring: tour("my-work-tabs") };
const guided: Step = { path: /\/slides\/.*mode=guided/, ring: tour("decision-buttons") };
const guidedWithoutObjects: Step = {
  path: guided.path,
  ring: tour("mode-switch"),
  alternative: "1",
};
const adjudicate: Step = {
  path: /^\/tasks\/[^/]+\/adjudicate/,
  ring: tour("decision-buttons"),
};
const slide: Step = { path: /\/slides\/[^/?]+/, ring: '[data-testid="magnification-bar"]' };
const search: Step = { path: home, ring: tour("top-search") };
const account: Step = { path: home, ring: tour("account-menu") };

const ownSteps = [sidebar, upload, project, newTask, myWork, guided, search, account];
const newcomerSteps: Step[] = [
  sidebar,
  { path: home, ring: tour("top-new-project") },
  myWork,
  search,
  account,
];
const roleSteps: Record<string, Step[]> = {
  DH: [sidebar, upload, project, newTask, queue, report, myWork, search, account],
  TB: [sidebar, project, myWork, slide, search, account],
  AK: [sidebar, project, myWork, guidedWithoutObjects, adjudicate, search, account],
  JR: [sidebar, upload, project, newTask, myWork, search, account],
  SM: [sidebar, project, myWork, guidedWithoutObjects, search, account],
};

const tourOf = (page: Page) => page.getByRole("dialog", { name: "Quick tour" });

const boxOf = async (locator: Locator) => {
  const box = await locator.boundingBox();
  if (box === null) throw new Error("not on the page");
  return box;
};

async function checkStep(page: Page, steps: readonly Step[], index: number) {
  const step = steps[index];
  if (step === undefined) throw new Error(`no step ${index}`);
  const label = `step ${index + 1}, ${step.ring}`;
  const card = tourOf(page);
  await expect(card, label).toContainText(`Step ${index + 1} of ${steps.length}`);
  await expect
    .poll(() => page.url().replace(/^https?:\/\/[^/]+/, ""), { message: label })
    .toMatch(step.path);
  await expect(page.getByTestId("tour-ring"), label).toBeVisible();
  await expect(card, label).toHaveAttribute("data-match", step.alternative ?? "0");
  const control = page.locator(step.ring).locator("visible=true").first();
  await expect
    .poll(
      async () => {
        const ring = await boxOf(page.getByTestId("tour-ring"));
        const box = await boxOf(control);
        return Math.max(
          Math.abs(ring.x + ring.width / 2 - box.x - box.width / 2),
          Math.abs(ring.y + ring.height / 2 - box.y - box.height / 2),
        );
      },
      { message: `${label} is ringed` },
    )
    .toBeLessThan(2);
  await expect(page.getByTestId("tour-anchor-missing")).toHaveCount(0);
}

async function walk(page: Page, steps: readonly Step[], from = 0) {
  for (let index = from; index < steps.length; index += 1) {
    await checkStep(page, steps, index);
    const last = index === steps.length - 1;
    await tourOf(page)
      .getByRole("button", { name: last ? "Done" : "Next" })
      .click();
  }
  await expect(tourOf(page)).toBeHidden();
}

async function openHelp(page: Page) {
  await page.getByRole("button", { name: "Account menu" }).click();
  await page.getByRole("menuitem", { name: "Help and what's new" }).click();
  return page.getByRole("dialog", { name: "Help" });
}

const offerOf = (page: Page) => page.getByRole("region", { name: "Tour offer" });

test("the offer on Home rings a control on every step until Done", async ({ page }) => {
  test.slow();
  await page.goto("/");
  const offer = offerOf(page);
  await expect(offer).toBeVisible({ timeout: 20_000 });
  const offerBackground = await offer.evaluate((node) => getComputedStyle(node).backgroundColor);
  expect(offerBackground).not.toMatch(/rgba\(0, 0, 0, 0\)|transparent/);
  await expect(page.getByRole("region", { name: "Quick survey" })).toBeHidden();
  await offer.getByRole("button", { name: "Take the tour" }).click();
  await walk(page, ownSteps);
  await expect(offer).toBeHidden();
  await expect((await openHelp(page)).getByRole("button", { name: "Take the tour" })).toBeVisible();
});

for (const [persona, steps] of Object.entries(roleSteps)) {
  test(`the tour follows the role of ${persona} and rings a control on every step`, async ({
    page,
  }) => {
    test.slow();
    await page.addInitScript(
      (key) => window.sessionStorage.setItem("parfocal.fake.tour-persona", key),
      persona,
    );
    await page.goto("/");
    await offerOf(page).getByRole("button", { name: "Take the tour" }).click();
    await walk(page, steps);
  });
}

test("a person with no project and no task gets a tour from Home and from Help", async ({
  page,
}) => {
  test.slow();
  await page.goto("/");
  await page.locator('[data-slot="workspace-switch"]').click();
  await page.getByRole("menuitem", { name: /Charles University AI Lab/ }).click();
  await expect(page.locator('[data-slot="workspace-switch"]')).toContainText("Charles University");
  await offerOf(page).getByRole("button", { name: "Take the tour" }).click();
  await walk(page, newcomerSteps);
  await (await openHelp(page)).getByRole("button", { name: "Take the tour" }).click();
  await walk(page, newcomerSteps);
});

test("Help starts the tour, and stopping, going back and reloading keep the place", async ({
  page,
}) => {
  test.slow();
  await page.goto("/");
  const help = await openHelp(page);
  await expect(help).toContainText("Review an AI result");
  await expect(help.getByRole("heading", { name: "What's new" })).toBeVisible();
  await expect(help.getByRole("heading", { name: /^v\d+\.\d+\.\d+ \(/ }).first()).toBeVisible();
  await expect(help.getByTestId("app-version")).toHaveText(/^You are running v\d+\.\d+\.\d+$/);
  const notes = await help.locator("details[open] li").allTextContents();
  expect(notes.length).toBeGreaterThan(0);
  for (const note of notes) expect(note).not.toMatch(/[A-Z]{2,}-\d+|^Claim/);
  const box = await help.boundingBox();
  expect(box?.width ?? 0).toBeGreaterThanOrEqual(640);
  const footerTops = await help.locator("button:visible").evaluateAll((buttons) =>
    buttons
      .filter((button) =>
        /^(Close|Open the shortcut sheet|Take the tour|Resume the tour)/.test(
          button.textContent ?? "",
        ),
      )
      .map((button) => {
        const rect = button.getBoundingClientRect();
        return Math.round((rect.top + rect.bottom) / 2 / 4);
      }),
  );
  expect(footerTops.length).toBe(3);
  expect(new Set(footerTops).size).toBe(1);
  await page.mouse.move(0, 0);
  const results = await new AxeBuilder({ page })
    .include('[role="dialog"]')
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .exclude("[data-base-ui-focus-guard]")
    .analyze();
  expect(results.violations.map((item) => item.id)).toEqual([]);
  await help.getByRole("button", { name: "Take the tour" }).click();
  const card = tourOf(page);
  for (const index of [0, 1, 2, 3, 4]) {
    await checkStep(page, ownSteps, index);
    await card.getByRole("button", { name: "Next" }).click();
  }
  await checkStep(page, ownSteps, 5);
  await card.getByRole("button", { name: "Back" }).click();
  await checkStep(page, ownSteps, 4);
  await page.reload();
  await checkStep(page, ownSteps, 4);
  await card.getByRole("button", { name: "Stop" }).click();
  await expect(card).toBeHidden();
  await page.goto("/");
  const reopened = await openHelp(page);
  await expect(offerOf(page)).toBeHidden();
  await reopened.getByRole("button", { name: "Resume the tour" }).click();
  await walk(page, ownSteps, 4);
});

test("the tour stays in reach beside the sign off window", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Account menu" }).click();
  await page.getByRole("menuitem", { name: "Tour of the app" }).click();
  await page
    .getByRole("dialog", { name: "Tour of the app" })
    .getByRole("button", { name: "Play Sign off, evaluation and dataset" })
    .click();
  const bubble = page.getByTestId("tour-bubble");
  await bubble.getByRole("button", { name: "Go on as myself" }).click();
  await expect(page.getByRole("dialog", { name: /^Sign off RT/ })).toBeVisible();
  await bubble.getByRole("button", { name: "Next" }).focus();
  await expect(bubble.getByRole("button", { name: "Next" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(bubble).toContainText(/Step \d+ of/);
  await expect(bubble.getByTestId("tour-switch")).toBeVisible();
});

test("a slow save of an earlier step does not undo a finished tour", async ({ page }) => {
  test.slow();
  await page.goto("/");
  await page.evaluate((late) => {
    const send = window.fetch;
    const landed: number[] = [];
    Object.assign(window, { landedPlaces: landed });
    window.fetch = async (input, init) => {
      const request = new Request(input, init);
      if (request.method !== "PUT" || !request.url.includes("/api/me/setting-layers"))
        return send(input, init);
      const body = (await request.clone().json()) as { values: { tour_progress: number } };
      const place = body.values.tour_progress;
      if (place === late) await new Promise((resolve) => setTimeout(resolve, 6000));
      const response = await send(request);
      landed.push(place);
      return response;
    };
  }, ownSteps.length - 1);
  await offerOf(page).getByRole("button", { name: "Take the tour" }).click();
  await walk(page, ownSteps);
  await expect
    .poll(
      () => page.evaluate(() => (window as unknown as { landedPlaces: number[] }).landedPlaces),
      {
        timeout: 20_000,
      },
    )
    .toEqual([...Array(ownSteps.length - 1).keys()].map((index) => index + 1).concat(10));
  await expect((await openHelp(page)).getByRole("button", { name: "Take the tour" })).toBeVisible();
  await page.reload();
  await expect((await openHelp(page)).getByRole("button", { name: "Take the tour" })).toBeVisible();
});

test("leaving the page sends a place that still waits to be saved", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => {
    const send = window.fetch;
    const kept: number[] = [];
    Object.assign(window, { keptPlaces: kept });
    window.fetch = async (input, init) => {
      const request = new Request(input, init);
      if (request.method !== "PUT" || !request.url.includes("/api/me/setting-layers"))
        return send(input, init);
      const body = (await request.clone().json()) as { values: { tour_progress: number } };
      if (init?.keepalive === true) kept.push(body.values.tour_progress);
      else await new Promise((resolve) => setTimeout(resolve, 8000));
      return send(request);
    };
  });
  await offerOf(page).getByRole("button", { name: "Take the tour" }).click();
  for (const index of [0, 1]) {
    await checkStep(page, ownSteps, index);
    await tourOf(page).getByRole("button", { name: "Next" }).click();
  }
  await checkStep(page, ownSteps, 2);
  await page.evaluate(() => window.dispatchEvent(new Event("pagehide")));
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { keptPlaces: number[] }).keptPlaces))
    .toEqual([2]);
});
