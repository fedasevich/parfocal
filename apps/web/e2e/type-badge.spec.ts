import { expect, type Page, test } from "./a11y.ts";
import { askBlind } from "./blind-task.ts";

const p07 = "00000000-0000-4000-8003-000000000007";
const rt14 = "00000000-0000-4000-8007-000000000014";
const cellsSlide = "00000000-0000-4000-8005-000000000008";
const guidedCell = `/tasks/${rt14}/guided?slide=00000000-0000-4000-8005-000000000001&scene=grid`;

const stroma = "#6ee7b7";
const immune = "#c084fc";

test.use({ viewport: { width: 1440, height: 900 } });

const badges = (page: Page) => page.locator('[data-slot="type-badge"]');

async function openCell(page: Page, cell: string, mode: "review" | "guided" = "review") {
  await page.goto(`/projects/${p07}/slides/${cellsSlide}?task=${rt14}&object=${cell}&mode=${mode}`);
  await expect(page.getByTestId("stage-review-objects")).toHaveAttribute("data-current", cell, {
    timeout: 30_000,
  });
}

test("the AI's sentence names the type on a badge in the class colour", async ({ page }) => {
  await openCell(page, "C2");
  const foot = page.getByTestId("object-foot");
  await expect(foot).toContainText("The AI says this is an immune cell, only 74% sure.");
  const badge = foot.locator('[data-slot="type-badge"]');
  await expect(badge).toHaveText("immune");
  await expect(badge).toHaveAttribute("data-colour", immune);
  await expect(badge).toHaveCSS("border-top-color", "rgb(192, 132, 252)");
  await expect(foot.locator('[data-slot="certainty-bar"]')).not.toHaveAttribute("data-low");

  await openCell(page, "C3", "guided");
  await expect(
    page.getByRole("heading", { name: "The AI says this is a stroma cell, only 58% sure." }),
  ).toBeVisible();
  await expect(badges(page).first()).toHaveAttribute("data-colour", stroma);
});

test("only low certainty turns amber and carries a mark", async ({ page }) => {
  await page.goto(guidedCell);
  await expect(page.getByText("The AI says this is a tumor cell, only 54% sure.")).toBeVisible();
  const bar = page.locator('[data-slot="certainty-bar"]').first();
  await expect(bar).toHaveAttribute("data-low", "true");
  await expect(bar.locator("svg")).toHaveCount(1);
});

test("a blind task shows no type badge and no certainty", async ({ page }) => {
  await askBlind(page);
  for (const mode of ["review", "guided"] as const) {
    await openCell(page, "C2", mode);
    await expect(page.getByText("What is this cell?").first()).toBeVisible();
    await expect(badges(page)).toHaveCount(0);
    await expect(page.locator('[data-slot^="certainty"]')).toHaveCount(0);
  }
});

test("the disagreements queue shows the AI's type on the same badge", async ({ page }) => {
  await page.goto("/tasks/00000000-0000-4000-8007-000000000014/disagreements");
  await page.locator('[data-slot="type-badge"]').first().waitFor({ timeout: 20_000 });
  await expect(badges(page).first()).toHaveAttribute("data-colour", /^#[0-9a-f]{6}$/);
});
