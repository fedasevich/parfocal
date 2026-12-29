import { pilotTasks } from "../src/study/study-model.ts";
import { expect, type Page, test } from "./a11y.ts";

type Refusal = { status: number; code?: string; title: string };

async function refuseAccept(page: Page, refusal: Refusal) {
  await page.addInitScript((answer) => {
    const real = window.fetch.bind(window);
    window.fetch = (input, init) => {
      const url = input instanceof Request ? input.url : String(input);
      if (!url.includes("/api/invitations/accept")) return real(input, init);
      return Promise.resolve(
        new Response(JSON.stringify({ type: "about:blank", ...answer }), {
          status: answer.status,
          headers: { "content-type": "application/problem+json" },
        }),
      );
    };
  }, refusal);
}

async function signedOutUntilTheCodeIsConfirmed(page: Page) {
  await page.addInitScript(() => {
    const real = window.fetch.bind(window);
    window.fetch = async (input, init) => {
      const url = input instanceof Request ? input.url : String(input);
      const joined = window.sessionStorage.getItem("e2e.confirmed") !== null;
      if (!joined && /\/api\/(me|invitations\/accept)(\?|$)/.test(url)) {
        return new Response(JSON.stringify({ title: "Sign in to continue", status: 401 }), {
          status: 401,
          headers: { "content-type": "application/problem+json" },
        });
      }
      const answer = await real(input, init);
      if (url.includes("/api/auth/sign-up/confirm") && answer.ok) {
        window.sessionStorage.setItem("e2e.confirmed", "yes");
      }
      return answer;
    };
  });
}

const invitation = "/invite?token=rt14-simona&scene=account";

const join = (page: Page) => page.getByRole("button", { name: "Join and open my first slide" });

const agree = (page: Page) => page.getByRole("checkbox", { name: /I agree/ }).check();

test("setup keeps every button on screen at 1280 by 720", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto("/setup");
  await expect(
    page.getByRole("heading", { level: 1, name: "What do you do in Parfocal?" }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Next: Workspace" })).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole("radio", { name: /Both/ })).toBeInViewport({ ratio: 1 });
});

test("sign in says which field is missing instead of calling it a wrong password", async ({
  page,
}) => {
  await page.goto("/sign-in?ended=30");
  const signIn = page.getByRole("button", { name: "Sign in", exact: true });
  await signIn.click();
  await expect(page.getByRole("alert")).toHaveText(
    "Enter your work email, like name@institution.org.",
  );
  const email = page.getByRole("textbox", { name: "Work email" });
  await expect(email).toHaveAttribute("aria-invalid", "true");
  await email.fill("lenka@fnvltava.example");
  await signIn.click();
  await expect(page.getByRole("alert")).toHaveText("Enter your password.");
  await expect(email).toHaveValue("lenka@fnvltava.example");
});

test("sign up puts what is wrong beside its field and keeps what was typed", async ({ page }) => {
  await page.goto("/sign-up");
  await page.getByRole("textbox", { name: "Full name" }).fill("Jana Nová");
  await page.getByRole("button", { name: "Create account" }).click();
  const email = page.getByRole("textbox", { name: "Work email" });
  await expect(email).toHaveAttribute("aria-invalid", "true");
  await expect(email.locator("..").getByRole("alert")).toHaveText(
    "Enter your work email, like name@institution.org.",
  );
  await expect(page.getByRole("textbox", { name: "Full name" })).toHaveValue("Jana Nová");
});

test("an invitation asks for nothing it cannot save and holds back without consent", async ({
  page,
}) => {
  await page.goto("/invite?token=rt14-simona");
  const accept = page.getByRole("button", { name: "Accept and create my account" });
  await expect(accept).toBeVisible();
  await expect(page.getByRole("button", { name: "Decline" })).toHaveCount(0);
  await accept.click();
  await expect(page.getByRole("textbox", { name: "Email" })).toBeVisible();
  await expect(page.locator('input[type="password"]')).toHaveCount(0);
  await expect(page.getByRole("textbox")).toHaveCount(1);
  await expect(page.getByRole("checkbox", { name: /I agree/ })).not.toBeChecked();
  await page.getByRole("button", { name: "Join and open my first slide" }).click();
  await expect(page.getByRole("alert")).toHaveText(
    "Agree to the terms and the data processing agreement.",
  );
  await expect(page).toHaveURL(/\/invite\?/);
});

const refusals: [string, Refusal, string][] = [
  [
    "another address",
    { status: 403, code: "invitation-for-someone-else", title: "Sent to another address" },
    "Sign in with simona@fnvltava.example, the address the invite was sent to.",
  ],
  [
    "a suspended workspace",
    { status: 403, code: "tenant-suspended", title: "This workspace is suspended" },
    "This workspace is suspended",
  ],
  [
    "a used invitation",
    { status: 409, code: "invitation-used", title: "This invitation has already been accepted" },
    "This invitation has already been accepted",
  ],
  [
    "a member",
    {
      status: 409,
      code: "already-a-member",
      title: "This person is already a member of this workspace",
    },
    "This person is already a member of this workspace",
  ],
];

for (const [who, refusal, shown] of refusals) {
  test(`joining with ${who} says what happened and stays on the page`, async ({ page }) => {
    await refuseAccept(page, refusal);
    await page.goto(invitation);
    await agree(page);
    await join(page).click();
    await expect(page.getByRole("alert")).toHaveText(shown);
    await expect(page).toHaveURL(/\/invite\?/);
  });
}

test("a new person keeps the invitation through sign-up and the email code", async ({ page }) => {
  await signedOutUntilTheCodeIsConfirmed(page);
  await page.goto("/invite?token=rt14-simona");
  const accept = page.getByRole("button", { name: "Accept and create my account" });
  await expect(accept).toBeEnabled();
  await accept.click();
  await expect(page).toHaveURL(/\/sign-up\?return_to=/);
  await page.getByRole("textbox", { name: "Full name" }).fill("Simona Dvořáková");
  await page.getByRole("textbox", { name: "Work email" }).fill("simona@clinic.example");
  await page.getByLabel("Password", { exact: true }).fill("a-fresh-long-passphrase");
  await agree(page);
  await page.getByRole("button", { name: "Create account" }).click();
  await page.getByRole("textbox", { name: "Confirmation code" }).fill("481726");
  await page.getByRole("button", { name: "Confirm and set up" }).click();
  await expect(page).toHaveURL(/\/invite\?token=rt14-simona&scene=account$/);
  await agree(page);
  await join(page).click();
  await expect(page).toHaveURL(/\/projects\/[0-9a-f-]+\/slides\/[0-9a-f-]+\?task=/);
});

test("an invited person with an account signs in and lands back on the invitation", async ({
  page,
}) => {
  await page.addInitScript(() =>
    window.localStorage.setItem("parfocal.passkey-offer-declined", "yes"),
  );
  await page.goto("/invite?token=rt14-simona");
  await page.getByRole("button", { name: "I already have an account, sign in" }).click();
  await expect(page).toHaveURL(/\/sign-in\?return_to=/);
  await page.getByRole("button", { name: "Create an account" }).click();
  await expect(page).toHaveURL(/\/sign-up\?return_to=%2Finvite/);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.getByRole("textbox", { name: "Work email" }).fill("simona@fnvltava.example");
  await page.getByLabel("Password", { exact: true }).fill("correct-horse-staple");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(/\/invite\?token=rt14-simona&scene=account$/);
});

test("the old comments address opens the slide with its Comments tab", async ({ page }) => {
  await page.goto("/tasks/00000000-0000-4000-8007-000000000014/comments?thread=T2");
  await expect(page).toHaveURL(/\/projects\/[0-9a-f-]+\/slides\/[0-9a-f-]+\?.*tab=comments/);
  await expect(page.getByTestId("stage-comments")).toBeVisible({ timeout: 30_000 });
});

test("a shared report link that leads nowhere still has a heading", async ({ page }) => {
  await page.goto("/shared-reports/nosuchtoken");
  await expect(page.getByRole("heading", { level: 1, name: "Shared report" })).toBeVisible();
});

test("the study join page names itself in the tab", async ({ page }) => {
  await page.goto("/study/join");
  await expect(page).toHaveTitle("Study · Parfocal");
});

for (const [name, path] of [
  ["Connect a model", "/admin?section=models&scene=addmodel"],
  ["The template editor", "/admin?section=templates&scene=tpledit"],
] as const) {
  test(`${name} has one main landmark`, async ({ page }) => {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.getByRole("main")).toHaveCount(1);
  });
}

for (const [path, card] of [
  ["/admin?section=projects", "New projects"],
  ["/admin?section=storage", "Sources"],
  ["/admin?section=api", "Tokens"],
  ["/team?tab=timing", "How long the work takes"],
] as const) {
  test(`headings on ${path} go from the page title to the cards without a gap`, async ({
    page,
  }) => {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 2, name: card, exact: true })).toBeVisible();
    await expect(page.getByRole("main").getByRole("heading", { level: 3 })).toHaveCount(0);
  });
}

test("testing a lab model asks the server and says what it answered", async ({ page }) => {
  await page.goto("/admin?section=models");
  const asked = page.waitForRequest((request) => /\/models\/[^/]+\/test$/.test(request.url()));
  await page.getByRole("button", { name: "Test", exact: true }).first().click();
  await asked;
  await expect(
    page.getByText(/answered in \d+ ms with \d+ cells on the sample tiles/),
  ).toBeVisible();
});

test("columns that hold buttons have a name for screen readers", async ({ page }) => {
  await page.goto("/admin?section=api");
  await expect(page.getByRole("columnheader", { name: "Actions" })).toHaveCount(1);
});

test("the main landmark sits inside no other landmark", async ({ page }) => {
  await page.goto("/team");
  await expect(page.getByRole("main")).toBeVisible();
  await expect(page.getByRole("region").filter({ has: page.getByRole("main") })).toHaveCount(0);
});

const shiftOf = (page: Page) =>
  page.evaluate(() => (window as unknown as { shifted: number }).shifted);

const countShifts = (page: Page) =>
  page.addInitScript(() => {
    const state = window as unknown as { shifted: number };
    state.shifted = 0;
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries() as unknown as {
        value: number;
        hadRecentInput: boolean;
      }[]) {
        if (!entry.hadRecentInput) state.shifted += entry.value;
      }
    }).observe({ type: "layout-shift", buffered: true });
  });

for (const [path, ready, most] of [
  ["/settings/display", "Display", 0.02],
  ["/admin?section=api", "P07 incoming", 0.05],
  ["/admin?section=projects", "Class lists", 0.025],
  ["/study/console", "No participant yet", 0.05],
] as const) {
  test(`${path} keeps its layout while it loads`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await countShifts(page);
    await page.goto(path, { waitUntil: "networkidle" });
    await expect(page.getByText(ready).first()).toBeVisible();
    expect(await shiftOf(page)).toBeLessThan(most);
  });
}

test("the New projects card keeps its height when its class list arrives", async ({ page }) => {
  await page.addInitScript(() => {
    const original = window.fetch.bind(window);
    let release: () => void = () => undefined;
    const waiting = new Promise<void>((resolve) => {
      release = resolve;
    });
    Object.assign(window, { releaseAnswer: () => release() });
    window.fetch = async (input, init) => {
      const url = new URL(input instanceof Request ? input.url : String(input), location.href);
      if (url.pathname.endsWith("/me/setting-layers")) await waiting;
      return original(input, init);
    };
  });
  await page.goto("/admin?section=projects");
  const card = page.locator("section").filter({ hasText: "Class lists" }).last();
  const choice = page.getByRole("combobox", { name: "Class list of new projects" });
  await expect(card).toContainText("Built-in lists");
  await expect(choice).toHaveCount(0);
  const before = (await card.boundingBox())?.height;
  await page.evaluate(() => (window as unknown as { releaseAnswer: () => void }).releaseAnswer());
  await expect(choice).toBeVisible();
  expect((await card.boundingBox())?.height).toBe(before);
});

test("Home keeps its layout with the tour offer and without it", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await countShifts(page);
  const offer = page.getByRole("region", { name: "Tour offer" });
  await page.goto("/", { waitUntil: "networkidle" });
  await expect(offer).toBeVisible();
  expect(await shiftOf(page)).toBeLessThan(0.02);
  await offer.getByRole("button", { name: "Not now" }).click();
  await expect(offer).toHaveCount(0);
  await page.reload({ waitUntil: "networkidle" });
  await expect(page.getByRole("region", { name: "Activity" })).toBeVisible();
  await expect(offer).toHaveCount(0);
  expect(await shiftOf(page)).toBeLessThan(0.02);
});

test("a shared report shows its whole tables at 1280 wide, under second level headings", async ({
  page,
  context,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto("/tasks/00000000-0000-4000-8007-000000000014/evaluation");
  await page.getByRole("button", { name: /Compare and share/ }).click();
  await page.getByRole("button", { name: "Read-only link" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: /Make a link/ }).click();
  const field = dialog.getByRole("textbox", { name: "New link" });
  await expect(field).toHaveValue(/\/shared-reports\/\w+$/);
  const link = new URL(await field.inputValue());
  const reader = await context.newPage();
  await reader.setViewportSize({ width: 1280, height: 720 });
  await reader.goto(link.pathname);
  await expect(reader.getByRole("heading", { level: 2, name: "Decisions" })).toBeVisible();
  await expect(reader.getByRole("heading", { level: 3 })).toHaveCount(0);
  const cut = await reader.locator("table").evaluateAll(
    (tables) =>
      tables.filter((table) => {
        const box = table.parentElement;
        return box !== null && box.scrollWidth > box.clientWidth + 1;
      }).length,
  );
  expect(cut).toBe(0);
});

test("the keyboard stays out of the screen a replay shows", async ({ page }) => {
  test.setTimeout(120_000);
  test.info().annotations.push({
    type: "skip-axe",
    description: "axe cannot enter the sandboxed replay frame",
  });
  await page.goto("/study/console");
  await page.getByLabel("Task set JSON").fill(JSON.stringify(pilotTasks));
  await page.getByRole("button", { name: "Save tasks" }).click();
  await page.getByLabel("Participant code").fill("P1");
  await page.getByRole("button", { name: "Start session" }).click();
  const popup = page.waitForEvent("popup");
  await page.getByRole("button", { name: "Start task", exact: true }).click();
  const task = await popup;
  await task.getByTestId("slide-row").filter({ hasText: "tumor_044" }).click();
  await expect(page.getByTestId("study-task-card")).toContainText("2/10", { timeout: 30_000 });
  const replay = page.getByRole("button", { name: "Replay" }).first();
  await expect(replay).toBeEnabled({ timeout: 30_000 });
  await replay.click();
  await expect(page.getByTestId("replay-stage")).toHaveAttribute("data-ready", "true");
  await expect(page.getByTestId("replay-screen")).toHaveAttribute("inert", "");
});

test("a cost per slide that was not saved goes back and says so", async ({ page }) => {
  await page.addInitScript(() => {
    const real = window.fetch.bind(window);
    window.fetch = (input, init) => {
      const request = new Request(input, init);
      return request.method !== "GET" && /estimate/.test(request.url)
        ? Promise.resolve(new Response(null, { status: 500 }))
        : real(request);
    };
  });
  await page.goto("/admin?section=models");
  const field = page.getByRole("textbox", { name: /Estimated cost per slide/ }).first();
  const saved = await field.inputValue();
  await field.fill("7.25");
  await field.press("Enter");
  await expect(page.getByText(/The estimate for .* was not saved/)).toBeVisible();
  await expect(field).toHaveValue(saved);
});

test("the cost per slide box shows its whole hint at 1280 wide", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto("/admin?section=models");
  const field = page.getByRole("textbox", { name: /Estimated cost per slide/ }).first();
  await expect(field).toBeVisible();
  const spare = await field.evaluate((input: HTMLInputElement) => {
    const style = getComputedStyle(input);
    const context = document.createElement("canvas").getContext("2d");
    if (context === null) return -1;
    context.font = style.font;
    const room =
      input.clientWidth -
      Number.parseFloat(style.paddingLeft) -
      Number.parseFloat(style.paddingRight);
    return room - context.measureText(input.placeholder).width;
  });
  expect(spare).toBeGreaterThanOrEqual(0);
});

test("the last column of the audit log is named after the flag it shows", async ({ page }) => {
  await page.goto("/admin?section=audit");
  await expect(page.getByRole("columnheader", { name: "Flag" })).toBeAttached();
  await expect(page.getByRole("columnheader", { name: "Actions" })).toHaveCount(0);
});

test("Home shows no share of agreement when there is nothing to measure", async ({ page }) => {
  await page.addInitScript(() => {
    const real = window.fetch.bind(window);
    window.fetch = async (input, init) => {
      const response = await real(input, init);
      if (!new URL(response.url || location.href).pathname.endsWith("/api/me/home"))
        return response;
      const home = (await response.json()) as { week: Record<string, unknown> };
      return Response.json({ ...home, week: { ...home.week, agree_share: null } });
    };
  });
  await page.goto("/");
  const share = page.getByText("agree with the AI").locator("..");
  await expect(share).toContainText("n/a");
  await expect(share).not.toContainText("%");
});
