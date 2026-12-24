import { expect, test } from "./a11y.ts";

const rt14 = "00000000-0000-4000-8007-000000000014";

for (const [name, path] of [
  ["Home", "/"],
  ["My work", "/my-work"],
  ["All slides in My work", "/my-work?tab=all"],
  ["Team", "/team"],
  ["Notifications", "/notifications"],
  ["AI runs", "/ai-runs"],
  ["Evaluation", `/tasks/${rt14}/evaluation`],
] as const) {
  test(`${name} says that it could not load and loads on Try again`, async ({ page }) => {
    await page.addInitScript(() => {
      const real = window.fetch.bind(window);
      const state = window as unknown as { apiWorks?: boolean };
      window.fetch = (input, init) => {
        const url = input instanceof Request ? input.url : String(input);
        const kept = !url.includes("/api/") || /\/(me|session)(\?|$)/.test(url);
        if (state.apiWorks || kept) return real(input, init);
        return Promise.resolve(
          new Response("{}", { status: 500, headers: { "content-type": "application/json" } }),
        );
      };
    });
    await page.goto(path);
    const alert = page.getByRole("main").getByRole("alert").filter({ hasText: "could not load" });
    await expect(alert).toBeVisible({ timeout: 20_000 });
    await expect(page.getByRole("main").getByRole("status", { name: /^Loading/ })).toHaveCount(0);
    await expect(page.getByRole("main").getByText(/^(Nothing to review|No AI runs)/)).toHaveCount(
      0,
    );
    await page.evaluate(() => {
      (window as unknown as { apiWorks?: boolean }).apiWorks = true;
    });
    await alert.getByRole("button", { name: "Try again" }).click();
    await expect(alert).toHaveCount(0);
  });
}
