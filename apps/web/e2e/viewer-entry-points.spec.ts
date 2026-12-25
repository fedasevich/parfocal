import { expect, test } from "./a11y.ts";

const p07 = "00000000-0000-4000-8003-000000000007";
const rt14 = "00000000-0000-4000-8007-000000000014";

test("project slide rows are links into the viewer", async ({ page }) => {
  await page.goto(`/projects/${p07}`);
  const live = /\/projects\/[^/]+\/slides\/[^/?]+$/;
  const link = page.getByTestId("slide-link").first();
  await expect(link).toHaveAttribute("href", live);
  const open = page.getByTestId("slide-row").first().getByRole("button", { name: "Open" });
  await expect(open).toHaveAttribute("href", live);
  await link.click();
  await expect(page).toHaveURL(live);
});

test("Automatic imports opens its block in the project settings", async ({ page }) => {
  await page.goto(`/projects/${p07}`);
  await page.getByRole("button", { name: "More project actions" }).click();
  await page.getByRole("menuitem", { name: "Automatic imports" }).click();
  await expect(page).toHaveURL(/tab=settings#automatic-imports$/);
  await expect(page.locator("#automatic-imports")).toBeInViewport();
});

test("the links to Admin in the project settings open the place they name", async ({ page }) => {
  const settings = page.getByTestId("project-settings");
  await page.goto(`/projects/${p07}?tab=settings&as=DH`);
  await settings.getByRole("button", { name: "Manage" }).click();
  await expect(page).toHaveURL(/\/admin\?section=api$/);
  await expect(page.getByRole("heading", { name: "API and webhooks", exact: true })).toBeVisible();
  await page.goBack();
  await settings.getByRole("link", { name: "Edit the form" }).click();
  await expect(page).toHaveURL(/\/admin\?section=templates$/);
  await page.goBack();
  await settings.getByRole("link", { name: "Invite people" }).click();
  await expect(page.getByRole("dialog", { name: /Invite/ })).toBeVisible();
});

test("a project task row opens its slides, evaluation and disagreements, and dataset once signed off", async ({
  page,
}) => {
  await page.goto(`/projects/${p07}?tab=tasks&as=DH`);
  const row = page.getByTestId("task-row").filter({ hasText: "RT-14" });
  const more = row.getByRole("button", { name: "More actions for RT-14" });
  await more.click();
  await expect(page.getByRole("menuitem", { name: "Slides" })).toHaveAttribute("href", /task=/);
  await page.keyboard.press("Escape");
  for (const [item, path] of [
    ["Evaluation", /\/evaluation$/],
    ["Disagreements", /\/disagreements/],
  ] as const) {
    await more.click();
    await page.getByRole("menuitem", { name: item, exact: true }).click();
    await expect(page).toHaveURL(path);
    await page.goBack();
  }
  await more.click();
  await expect(page.getByRole("menuitem", { name: "Dataset" })).toHaveCount(0);
  await page.goto(`/projects/${p07}?tab=tasks`);
  await page
    .getByTestId("task-row")
    .filter({ hasText: "RT-09" })
    .getByRole("button", { name: "More actions for RT-09" })
    .click();
  await page.getByRole("menuitem", { name: "Dataset", exact: true }).click();
  await expect(page).toHaveURL(/\/dataset$/);
});

test("Team links each task to its slides", async ({ page }) => {
  await page.goto("/team?task=" + rt14);
  const team = page.getByRole("region", { name: /^RT-14 · / }).first();
  await team.getByRole("button", { name: /^More actions for / }).click();
  await expect(page.getByRole("menuitem", { name: "Slides" })).toHaveAttribute(
    "href",
    new RegExp(`task=${rt14}`),
  );
});

test("each disagreement opens its object in the full viewer", async ({ page }) => {
  await page.goto(`/tasks/${rt14}/disagreements?stage=open`);
  const link = page.getByRole("link", { name: "Open T4 in the full viewer" });
  await expect(link).toHaveAttribute("href", new RegExp(`task=${rt14}&object=T4`));
  await link.click();
  await expect(page).toHaveURL(new RegExp(`/slides/[^?]+\\?task=${rt14}&object=T4`));
});

test("the evaluation report opens each listed object in the full viewer", async ({ page }) => {
  await page.goto(`/tasks/${rt14}/evaluation?scene=report`);
  const link = page.getByTestId("report-viewer-link").first();
  await expect(link).toHaveAttribute("href", new RegExp(`task=${rt14}&object=`));
});

test("My work slide names are links a new tab can open", async ({ page }) => {
  await page.goto("/my-work?tab=all");
  const link = page.getByTestId("slide-link").first();
  await expect(link).toHaveAttribute("href", /\/(slides|tasks)\//);
  await link.click();
  await expect(page).toHaveURL(/tab=all/);
});
