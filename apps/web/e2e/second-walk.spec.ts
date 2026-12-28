import { expect, type Page, test } from "./a11y.ts";

async function refuseAccept(page: Page, status: number) {
  await page.addInitScript((answer) => {
    const real = window.fetch.bind(window);
    window.fetch = (input, init) => {
      const url = input instanceof Request ? input.url : String(input);
      if (!url.includes("/api/invitations/accept")) return real(input, init);
      return Promise.resolve(
        new Response(JSON.stringify({ title: "Refused", status: answer, code: "refused" }), {
          status: answer,
          headers: { "content-type": "application/problem+json" },
        }),
      );
    };
  }, status);
}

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
  await page.getByRole("checkbox", { name: /I agree/ }).click();
  await page.getByRole("button", { name: "Join and open my first slide" }).click();
  await expect(page.getByRole("alert")).toHaveText(
    "Agree to the terms and the data processing agreement.",
  );
  await expect(page).toHaveURL(/\/invite\?/);
});

test("an invitation for another address says so and stays on the page", async ({ page }) => {
  await refuseAccept(page, 403);
  await page.goto("/invite?token=rt14-simona&scene=account");
  await page.getByRole("button", { name: "Join and open my first slide" }).click();
  await expect(page.getByRole("alert")).toHaveText(
    "Sign in with simona@fnvltava.example, the address the invite was sent to.",
  );
  await expect(page).toHaveURL(/\/invite\?/);
});

test("joining while signed out goes to sign in and remembers the invitation", async ({ page }) => {
  await refuseAccept(page, 401);
  await page.goto("/invite?token=rt14-simona&scene=account");
  await page.evaluate(() => {
    const push = window.history.pushState.bind(window.history);
    const seen: string[] = [];
    Object.assign(window, { seenAddresses: seen });
    window.history.pushState = (data, unused, url) => {
      seen.push(String(url));
      push(data, unused, url);
    };
  });
  await page.getByRole("button", { name: "Join and open my first slide" }).click();
  const back = () =>
    page.evaluate(() => {
      const seen = (window as unknown as { seenAddresses: string[] }).seenAddresses;
      const signIn = seen.find((address) => address.includes("/sign-in"));
      return signIn && new URL(signIn, window.location.origin).searchParams.get("return_to");
    });
  await expect.poll(back).toBe("/invite?token=rt14-simona&scene=account");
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
