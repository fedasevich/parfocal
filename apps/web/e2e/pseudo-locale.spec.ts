import { expect, test } from "@playwright/test";
import { hasPlainLetters, pseudoLocaleKey } from "../src/i18n/locale.ts";

const converted = [
  { path: "/issue-pages/not-found", testId: "issue-not-found", english: "Page not found" },
  { path: "/issue-pages/expired", testId: "issue-session-expired", english: "Your session ended" },
];

for (const screen of converted) {
  test(`${screen.path} shows no plain letters in the en-XA pseudo locale`, async ({ page }) => {
    await page.addInitScript((key) => localStorage.setItem(key, "1"), pseudoLocaleKey);
    await page.goto(screen.path);
    const main = page.getByTestId(screen.testId);
    await expect(main).toBeVisible();
    await expect(main).not.toContainText(screen.english);
    const text = await main.innerText();
    expect(text.trim().length).toBeGreaterThan(20);
    expect(hasPlainLetters(text), text).toBe(false);
  });

  test(`${screen.path} reads in English by default`, async ({ page }) => {
    await page.goto(screen.path);
    await expect(page.getByTestId(screen.testId)).toContainText(screen.english);
  });
}

const screens = [
  {
    name: "settings",
    path: "/settings/display",
    role: "dialog",
    english: ["Preferences", "Notifications", "Privacy"],
  },
  {
    name: "admin",
    path: "/admin",
    role: "main",
    english: ["at a glance", "Audit log", "Invite people"],
  },
  {
    name: "home",
    path: "/",
    role: "main",
    english: [
      "Review the first slide",
      "Open the project",
      "Nothing here counts in a real evaluation",
    ],
  },
] as const;

for (const screen of screens) {
  test(`the ${screen.name} screen shows no English in the en-XA pseudo locale`, async ({
    page,
  }) => {
    await page.addInitScript((key) => localStorage.setItem(key, "1"), pseudoLocaleKey);
    await page.goto(screen.path);
    const main = page.getByRole(screen.role).first();
    await expect(main).toBeVisible({ timeout: 20_000 });
    await expect.poll(async () => (await main.innerText()).trim().length).toBeGreaterThan(200);
    for (const phrase of screen.english) await expect(main).not.toContainText(phrase);
  });
}

test("the shell shows no English in the en-XA pseudo locale", async ({ page }) => {
  await page.addInitScript((key) => localStorage.setItem(key, "1"), pseudoLocaleKey);
  await page.goto("/");
  const buttons = page.locator('[data-slot="top-bar"]').getByRole("button");
  await expect(buttons.nth(3)).toBeVisible({ timeout: 20_000 });
  await expect(
    buttons.and(
      page.getByRole("button", { name: /Notifications|Account menu|New project|Search/ }),
    ),
  ).toHaveCount(0);
});
