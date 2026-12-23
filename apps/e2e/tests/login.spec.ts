import { expect, test } from "@playwright/test";
import { readSession, sessionStatus, signIn, sql, username, zitadelIssuer } from "./support.ts";

function tokensDigest(subject: string): string {
  return sql(
    `SELECT md5(string_agg(encode(tokens, 'hex'), '')) FROM sessions WHERE subject = '${subject}'`,
  );
}

test("login returns to the deep link the user started from", async ({ page }) => {
  await signIn(page, "/projects/p07?tab=tasks");
  expect(new URL(page.url()).search).toBe("?tab=tasks");
  const session = await readSession(page);
  expect(session).toMatchObject({ email: username, operator: false });
  const cookies = await page.context().cookies();
  const sessionCookie = cookies.find((cookie) => cookie.name === "__Host-parfocal_session");
  expect(sessionCookie).toMatchObject({ httpOnly: true, secure: true, sameSite: "Strict" });
  expect(await page.evaluate("document.cookie")).not.toContain("parfocal_session");
});

test("an expired access token is refreshed on the server without the page noticing", async ({
  page,
}) => {
  await signIn(page, "/projects/p07?tab=slides");
  const { subject } = await readSession(page);
  const before = tokensDigest(subject);
  sql(
    `UPDATE sessions SET access_expires_at = now() - interval '1 minute' WHERE subject = '${subject}'`,
  );
  expect(await sessionStatus(page)).toBe(200);
  const refreshedFor = sql(
    `SELECT count(*) FROM sessions WHERE subject = '${subject}' AND access_expires_at > now() + interval '1 hour'`,
  );
  expect(Number(refreshedFor)).toBeGreaterThan(0);
  expect(tokensDigest(subject)).not.toBe(before);
  await page.reload();
  expect(await sessionStatus(page)).toBe(200);
});

test("logout ends the session, stays in the app and leaves no Zitadel sign-in", async ({
  page,
}) => {
  await signIn(page, "/projects/p07?tab=tasks");
  await page.goto("/api/auth/logout");
  await expect.poll(() => new URL(page.url()).pathname, { timeout: 15_000 }).toBe("/sign-in");
  expect(new URL(page.url()).origin).not.toBe(new URL(zitadelIssuer).origin);
  await expect(page.getByLabel("Work email")).toBeVisible();
  expect(await sessionStatus(page)).toBe(401);
  await page.goto("/api/auth/login?return_to=/projects/p07?tab=tasks");
  expect(new URL(page.url()).origin).toBe(new URL(zitadelIssuer).origin);
  await expect(page.getByRole("textbox").first()).toBeVisible();
  await expect(page.locator("input[type=password]")).toHaveCount(0);
});
