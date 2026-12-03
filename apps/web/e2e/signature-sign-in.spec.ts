import type { Page, Request } from "@playwright/test";
import { expect, test } from "./telemetry-capture.ts";

const rt14 = "00000000-0000-4000-8007-000000000014";
const password = "correct-horse-staple";

test.setTimeout(120_000);

const isReauth = (request: Request) =>
  request.url().endsWith("/api/auth/login") &&
  request.method() === "POST" &&
  (request.postDataJSON() as { reauth?: boolean } | null)?.reauth === true;

const refusedSignature = (page: Page) =>
  page.waitForResponse(
    (response) => response.status() === 403 && response.request().method() === "POST",
  );

async function signsAfterTheSignInStep(page: Page, click: () => Promise<void>) {
  const refused = refusedSignature(page);
  const reauth = page.waitForRequest(isReauth);
  await click();
  expect(await (await refused).json()).toMatchObject({ code: "fresh-sign-in-needed" });
  const login = (await reauth).postDataJSON() as { return_to: string; login_hint: string };
  expect(login.login_hint).toMatch(/@/);
  expect(new URL(page.url()).pathname).toBe(new URL(login.return_to, page.url()).pathname);
}

test("a task sign-off asks for the sign-in step before it signs", async ({ page }) => {
  await page.goto(`/tasks/${rt14}/sign-off?scene=ready`);
  const sign = page.getByRole("button", { name: /^Sign with single sign-on/ });
  await signsAfterTheSignInStep(page, () => sign.click());
  await expect(page.getByText(/Evaluation v\d+ is signed\. Reviewers are told\./)).toBeVisible();
});

test("the password fallback checks the password before it signs", async ({ page }) => {
  await page.goto(`/tasks/${rt14}/sign-off?scene=ssofail`);
  await page.getByRole("button", { name: "Use my password instead" }).click();
  await page.getByLabel(/Password for/).fill("not the password");
  await page.getByRole("button", { name: /^Sign with password/ }).click();
  await expect(page.getByText("That password did not work. Nothing was signed.")).toBeVisible();
  await page.getByLabel(/Password for/).fill(password);
  await page.getByRole("button", { name: /^Sign with password/ }).click();
  await expect(page.getByText(/Evaluation v\d+ is signed\. Reviewers are told\./)).toBeVisible();
});
