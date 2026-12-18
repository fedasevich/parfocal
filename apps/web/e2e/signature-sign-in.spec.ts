import type { Request } from "@playwright/test";
import { expect, test } from "./telemetry-capture.ts";

const rt14 = "00000000-0000-4000-8007-000000000014";
const password = "correct-horse-staple";

test.setTimeout(120_000);

const leavesForTheIdentityProvider = (request: Request) =>
  request.url().includes("/api/auth/login") || request.url().includes("/api/auth/logout");

test("a task sign-off asks for the password in place before it signs", async ({ page }) => {
  const left: string[] = [];
  page.on("request", (request) => {
    if (leavesForTheIdentityProvider(request)) left.push(request.url());
  });
  await page.goto(`/tasks/${rt14}/sign-off?scene=ready`);
  const refused = page.waitForResponse(
    (response) => response.status() === 403 && response.request().method() === "POST",
  );
  await page.getByRole("button", { name: /^Sign with single sign-on/ }).click();
  expect(await (await refused).json()).toMatchObject({ code: "fresh-sign-in-needed" });
  await expect(page.getByText("Confirm it is you")).toBeVisible();
  const signingPath = new URL(page.url()).pathname;
  await page.getByLabel(/Password for/).fill("not the password");
  await page.getByRole("button", { name: /^Sign with password/ }).click();
  await expect(page.getByText("That password did not work. Nothing was signed.")).toBeVisible();
  await page.getByLabel(/Password for/).fill(password);
  await page.getByRole("button", { name: /^Sign with password/ }).click();
  await expect(page.getByText(/Evaluation v\d+ is signed\. Reviewers are told\./)).toBeVisible();
  expect(new URL(page.url()).pathname).toBe(signingPath);
  expect(left).toEqual([]);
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
