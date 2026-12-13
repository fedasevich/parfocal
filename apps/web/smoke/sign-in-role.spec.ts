import { expect, test } from "@playwright/test";
import { readJson, signIn } from "./session.ts";

const reviewerEmail = process.env["PARFOCAL_ROLE_REVIEWER_A_EMAIL"] ?? "";
const reviewerPassword = process.env["PARFOCAL_ROLE_REVIEWER_A_PASSWORD"] ?? "";

type Me = { name?: string; display_name?: string };

test("a seeded reviewer signs in through the identity provider and sees their name in the top bar", async ({
  page,
  baseURL,
}) => {
  test.skip(
    reviewerEmail === "" || reviewerPassword === "",
    "PARFOCAL_ROLE_REVIEWER_A_EMAIL and PARFOCAL_ROLE_REVIEWER_A_PASSWORD are not set",
  );
  const origin = baseURL ?? "";
  await signIn(page, origin, { email: reviewerEmail, password: reviewerPassword });
  expect(new URL(page.url()).origin).toBe(new URL(origin).origin);

  await page.goto("/");
  const account = page.getByTitle(/\S.*: theme, settings, log out$/);
  await expect(account).toBeVisible();
  const title = (await account.getAttribute("title")) ?? "";
  const name = title.replace(/: theme, settings, log out$/, "");
  expect(name.trim()).not.toBe("");
  expect(name).not.toBe(reviewerEmail);

  const me = await readJson<Me>(page, "/api/me").catch(() => null);
  const known = me?.display_name ?? me?.name;
  if (known !== undefined && known !== "") expect(name).toBe(known);
});
