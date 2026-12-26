import { randomBytes } from "node:crypto";
import { expect, type Page, test } from "@playwright/test";
import {
  deleteZitadelUser,
  emailCode,
  forgetEmails,
  readSession,
  signIn,
  sql,
  zitadelUserExists,
  zitadelUserIds,
} from "./support.ts";

async function erase(page: Page, userId: string, confirm: boolean) {
  return page.evaluate(
    async ({ path, body }) => {
      const response = await fetch(path, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body,
      });
      return { status: response.status, text: await response.text() };
    },
    { path: `/api/platform/users/${userId}/erase`, body: JSON.stringify({ confirm }) },
  );
}

test("erasing a person deletes their account at Zitadel only after the confirmation", async ({
  page,
  browser,
}) => {
  test.setTimeout(120_000);
  const email = `e2e-erase-${randomBytes(4).toString("hex")}@parfocal.test`;
  const leaver = await browser.newContext();
  let operator = "";
  try {
    const signUp = await leaver.newPage();
    await signUp.goto("/sign-up");
    await signUp.getByLabel("Full name").fill("Erase Tester");
    await signUp.getByLabel("Work email").fill(email);
    await signUp.getByLabel("Password", { exact: true }).fill("a local sign-up passphrase");
    await signUp.getByRole("radio", { name: /Run evaluations/ }).click();
    await signUp.getByRole("checkbox", { name: /I agree to the terms/ }).check();
    await signUp.getByRole("button", { name: "Create account" }).click();
    const code = signUp.getByLabel("Confirmation code");
    await expect(code).toBeAttached();
    await code.fill(await emailCode(email));
    await signUp.getByRole("button", { name: /confirm/i }).click();
    await expect.poll(() => new URL(signUp.url()).pathname, { timeout: 30_000 }).toBe("/setup");
    const { subject } = await readSession(signUp);
    const userId = sql(`SELECT id FROM users WHERE subject = '${subject}'`);
    expect(userId).not.toBe("");

    await signIn(page, "/");
    operator = (await readSession(page)).subject;
    sql(`INSERT INTO platform_operators (subject) VALUES ('${operator}') ON CONFLICT DO NOTHING`);

    const asked = await erase(page, userId, false);
    expect(asked.status, asked.text).toBe(409);
    expect(asked.text).toContain("cannot be undone");
    expect(await zitadelUserExists(subject)).toBe(true);

    const erased = await erase(page, userId, true);
    expect(erased.status, erased.text).toBe(200);
    await expect.poll(() => zitadelUserExists(subject), { timeout: 20_000 }).toBe(false);
    await expect
      .poll(() => sql(`SELECT count(*) FROM account_deletions WHERE subject = '${subject}'`))
      .toBe("0");
  } finally {
    if (operator !== "") sql(`DELETE FROM platform_operators WHERE subject = '${operator}'`);
    for (const left of await zitadelUserIds(email)) await deleteZitadelUser(left);
    await forgetEmails(email);
    await leaver.close();
  }
});
