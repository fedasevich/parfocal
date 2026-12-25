import { expect, test } from "./a11y.ts";
import { holdApi, releaseApi } from "./hold-api.ts";

const guided =
  "/tasks/00000000-0000-4000-8007-000000000014/guided?slide=00000000-0000-4000-8005-000000000001&scene=grid";

for (const { late, part } of [
  { late: "saved decisions", part: "/decisions" },
  { late: "display settings", part: "/my-display" },
]) {
  test(`guided review opens on an undecided cell when the ${late} arrive late`, async ({
    page,
  }) => {
    await holdApi(page, part);
    await page.goto(guided);
    const panel = page.getByRole("tabpanel");
    const agree = panel.getByRole("button", { name: /^Agree/ });
    await expect(panel.getByRole("heading", { name: /^Do you agree that/ })).toBeVisible();
    const arrived = page.waitForResponse((response) => response.url().includes(part));
    await releaseApi(page);
    await arrived;
    await page.waitForTimeout(1_000);
    await expect(agree).toBeVisible();
    await expect(panel.getByRole("button", { name: "Change" })).toHaveCount(0);
  });
}
