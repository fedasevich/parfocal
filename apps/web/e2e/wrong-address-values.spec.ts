import { expect, test } from "./a11y.ts";

const p07 = "00000000-0000-4000-8003-000000000007";
const a1 = "00000000-0000-4000-8005-000000000001";
const rt14 = "00000000-0000-4000-8007-000000000014";

for (const wrong of ["layout=two", "tool=laser&x=7", "tab=nope&mode=fast", "peek=maybe"]) {
  test(`a slide opens when its address says ${wrong}`, async ({ page }) => {
    await page.goto(`/projects/${p07}/slides/${a1}?${wrong}`);
    await expect(page.getByTestId("slide-stage")).toHaveAttribute("data-state", "ready", {
      timeout: 20_000,
    });
    await expect(page.getByTestId("live-top-bar")).toBeVisible();
  });
}

const pages = [
  "/?scene=zz&modal=zz",
  "/my-work?tab=zz&view=zz&sort=zz",
  "/team?tab=zz&role=zz&scene=zz",
  "/ai-runs?tab=zz&status=zz&scene=zz",
  "/admin?section=zz&modal=zz&scene=zz",
  "/search?scope=zz&scene=zz",
  "/notifications?tab=zz&scene=zz",
  "/settings/viewer?scene=zz&modal=zz",
  `/projects/${p07}?tab=zz&modal=zz&scene=zz`,
  `/projects/${p07}/upload?step=zz&scene=zz`,
  `/projects/${p07}/tasks/new?step=zz&scene=zz&kind=zz`,
  `/tasks/${rt14}/evaluation?tab=zz&view=zz&scene=zz`,
  `/tasks/${rt14}/comments?filter=zz&scene=zz`,
  `/tasks/${rt14}/sign-off?scene=zz&modal=zz`,
];

test("every page opens when its address holds values it does not know", async ({ page }) => {
  test.setTimeout(120_000);
  for (const path of pages) {
    await page.goto(path);
    await expect(page.getByRole("heading").first(), path).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText("Something went wrong on our side"), path).toHaveCount(0);
  }
});
