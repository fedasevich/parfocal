import type { Locator, Page } from "@playwright/test";
import { expect, test } from "./a11y.ts";

const project = "00000000-0000-4000-8003-000000000007";
const task = "00000000-0000-4000-8007-000000000014";
const openTask = "00000000-0000-4000-8007-000000000013";

type Fault = "500" | "offline" | "none";

async function failRequests(page: Page, fault: Fault, only = "/api/") {
  await page.addInitScript(
    ({ first, only }) => {
      const real = window.fetch.bind(window);
      const state = window as unknown as { fault: string; held?: Promise<void> };
      state.fault = first;
      window.fetch = async (input, init) => {
        const url = input instanceof Request ? input.url : String(input);
        const signIn = only === "/api/" && /\/(me|session)(\?|$)/.test(url);
        if (!url.includes(only) || signIn) return real(input, init);
        await state.held;
        if (state.fault === "offline") throw new TypeError("Failed to fetch");
        if (state.fault === "500") {
          return new Response("{}", {
            status: 500,
            headers: { "content-type": "application/json" },
          });
        }
        return real(input, init);
      };
    },
    { first: fault, only },
  );
}

const setFault = (page: Page, fault: Fault) =>
  page.evaluate((next) => {
    (window as unknown as { fault: string }).fault = next;
  }, fault);

const errors = (page: Page): Locator =>
  page.getByRole("alert").filter({ has: page.getByRole("button", { name: "Try again" }) });

const emptyStates =
  /^(Nothing to review|Nothing here yet|Nothing matches|No AI runs|No tasks|No slides|0 of 0 shown|0 events)/;

async function retryAll(page: Page) {
  await expect(async () => {
    if ((await errors(page).count()) > 0) {
      await errors(page)
        .last()
        .getByRole("button", { name: "Try again" })
        .click({ timeout: 2_000 });
    }
    await expect(errors(page)).toHaveCount(0, { timeout: 5_000 });
  }).toPass({ timeout: 20_000 });
}

const pages: [string, string][] = [
  ["Home", "/"],
  ["My work", "/my-work"],
  ["All slides in My work", "/my-work?tab=all"],
  ["Team", "/team"],
  ["Task timing", "/team?tab=timing"],
  ["Notifications", "/notifications"],
  ["AI runs", "/ai-runs"],
  ["Evaluation", `/tasks/${task}/evaluation`],
  ["Project slides", `/projects/${project}`],
  ["Project review tasks", `/projects/${project}?tab=tasks`],
  ["Project settings", `/projects/${project}?tab=settings`],
  ["New review task", `/projects/${project}/tasks/new`],
  ["New annotate task", `/projects/${project}/tasks/new-annotate`],
  ["Upload", `/projects/${project}/upload`],
  ["Run a model", `/projects/${project}/run-model`],
  ["Task edit", `/tasks/${openTask}/edit`],
  ["Sign off", `/tasks/${task}/sign-off`],
  ["Disagreements", `/tasks/${task}/disagreements`],
  ["Adjudicate", `/tasks/${task}/adjudicate`],
  ["Dataset", `/tasks/${task}/dataset`],
  ["Search", "/search?q=slide"],
  ["Settings", "/settings/display"],
  ["Study console", "/study/console"],
  ["Admin overview", "/admin"],
  ["Admin people", "/admin?section=people"],
  ["Admin projects", "/admin?section=projects"],
  ["Admin models", "/admin?section=models"],
  ["Admin templates", "/admin?section=templates"],
  ["Admin storage", "/admin?section=storage"],
  ["Admin API", "/admin?section=api"],
  ["Admin audit log", "/admin?section=audit"],
  ["Admin security", "/admin?section=security"],
  ["Admin settings", "/admin?section=settings"],
];

const offlinePages = new Set([
  "Home",
  "My work",
  "Team",
  "Notifications",
  "AI runs",
  "Evaluation",
  "Project slides",
]);

for (const [name, path] of pages) {
  const faults: Fault[] = offlinePages.has(name) ? ["500", "offline"] : ["500"];
  for (const fault of faults) {
    test(`${name} says that it could not load on ${fault} and loads on Try again`, async ({
      page,
    }) => {
      await failRequests(page, fault);
      await page.goto(path);
      await expect(errors(page).last()).toBeVisible({ timeout: 20_000 });
      await expect(page.getByRole("status", { name: /^(Loading|Opening|Counting)/ })).toHaveCount(
        0,
      );
      await expect(page.getByRole("main").last().getByText(emptyStates)).toHaveCount(0);
      await setFault(page, "none");
      await retryAll(page);
    });
  }
}

test("Try again is reached by keyboard and shows that it is working", async ({ page }) => {
  await failRequests(page, "500");
  await page.goto("/team");
  const retry = errors(page).getByRole("button", { name: "Try again" });
  await expect(retry).toBeVisible({ timeout: 20_000 });
  await expect(async () => {
    await page.keyboard.press("Tab");
    await expect(retry).toBeFocused({ timeout: 200 });
  }).toPass({ timeout: 20_000 });
  await page.evaluate(() => {
    const state = window as unknown as { held?: Promise<void>; release?: () => void };
    state.held = new Promise((resolve) => {
      state.release = resolve;
    });
  });
  await setFault(page, "none");
  await page.keyboard.press("Enter");
  await expect(retry).toHaveAttribute("aria-busy", "true");
  await expect(retry).toBeFocused();
  await page.evaluate(() => (window as unknown as { release: () => void }).release());
  await expect(errors(page)).toHaveCount(0);
});

test("a background refresh that fails keeps what is shown", async ({ page }) => {
  await page.clock.install();
  await failRequests(page, "none");
  await page.goto("/admin?section=people");
  const rows = page.getByRole("main").getByRole("row");
  await expect(rows.nth(1)).toBeVisible();
  await expect(page.getByRole("status", { name: /^Loading/ })).toHaveCount(0);
  await expect(page.locator("[data-slot^=skeleton]")).toHaveCount(0);
  const shown = 35;
  await expect(rows).toHaveCount(shown);
  await setFault(page, "500");
  await page.clock.fastForward("10:00");
  await page.evaluate(() => window.dispatchEvent(new Event("visibilitychange")));
  await page.clock.runFor("00:10");
  await expect(rows).toHaveCount(shown);
  await expect(errors(page)).toHaveCount(0);
});

test("a project that is not yours keeps its own message", async ({ page }) => {
  await page.goto("/projects/00000000-0000-4000-8003-0000000000ff");
  await expect(page.getByRole("main").getByRole("heading").first()).toBeVisible();
  await expect(page.getByRole("status", { name: /^Loading/ })).toHaveCount(0);
  await expect(errors(page)).toHaveCount(0);
});

test("a disagreement queue that alone fails says so and loads on Try again", async ({ page }) => {
  await failRequests(page, "500", `/${task}/disagreement-queue`);
  await page.goto(`/tasks/${task}/disagreements`);
  await expect(errors(page)).toContainText("The disagreements could not load", {
    timeout: 20_000,
  });
  await setFault(page, "none");
  await retryAll(page);
});

for (const fault of ["500", "offline"] as const) {
  test(`a failing sign-in check on ${fault} says so and never leaves for sign-in`, async ({
    page,
  }) => {
    await failRequests(page, fault, "/api/me");
    await page.goto("/my-work");
    await expect(errors(page)).toContainText("Parfocal could not load", { timeout: 20_000 });
    await expect(page).toHaveURL(/\/my-work/);
    await setFault(page, "none");
    await retryAll(page);
    await expect(page.getByRole("heading", { name: "My work" })).toBeVisible();
  });
}

for (const view of ["guided", "cells"]) {
  test(`${view} review says that it could not be shown and Try again opens the slide`, async ({
    page,
  }) => {
    await failRequests(page, "500");
    await page.goto(`/tasks/${task}/${view}?slide=00000000-0000-4000-8005-000000000001`);
    await expect(page.getByRole("alert")).toContainText("The page could not be shown", {
      timeout: 20_000,
    });
    await expect(page.getByRole("status", { name: /^Loading/ })).toHaveCount(0);
    await page.addInitScript(() => {
      (window as unknown as { fault: string }).fault = "none";
    });
    await page.getByRole("button", { name: "Try again" }).click();
    await expect(page.getByTestId("slide-stage")).toHaveAttribute("data-state", "ready", {
      timeout: 20_000,
    });
    expect(new URL(page.url()).searchParams.get("mode")).toBe(view);
  });
}

test("Comments view says that it could not load and loads on Try again", async ({ page }) => {
  await failRequests(page, "500");
  await page.goto(`/tasks/${task}/comments?slide=00000000-0000-4000-8005-000000000001`);
  await expect(errors(page)).toContainText("could not load", { timeout: 20_000 });
  await expect(page.getByRole("status", { name: /^Loading/ })).toHaveCount(0);
  await setFault(page, "none");
  await retryAll(page);
});

test("comments that alone fail do not look like an empty list", async ({ page }) => {
  await failRequests(page, "500", "/threads");
  await page.goto(`/tasks/${task}/comments?slide=00000000-0000-4000-8005-000000000001`);
  await expect(errors(page)).toContainText("Comments could not load", { timeout: 20_000 });
  await setFault(page, "none");
  await retryAll(page);
});

test("the slide viewer says that it could not load and loads on Try again", async ({ page }) => {
  await failRequests(page, "500");
  await page.goto(`/projects/${project}/slides/00000000-0000-4000-8005-000000000001`);
  const retry = page.getByRole("button", { name: "Try again" });
  await expect(retry).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText(/could not (be )?(load|open)/i).first()).toBeVisible();
  await setFault(page, "none");
  await retry.click();
  await expect(page.getByTestId("slide-stage")).toHaveAttribute("data-state", "ready", {
    timeout: 20_000,
  });
});
