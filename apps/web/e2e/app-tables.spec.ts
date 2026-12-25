import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "./a11y.ts";

const p07 = "00000000-0000-4000-8003-000000000007";
const rt14 = "00000000-0000-4000-8007-000000000014";

const wcagTags = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22a", "wcag22aa"];

test.setTimeout(90_000);

const violationsOf = async (page: Page) => {
  const results = await new AxeBuilder({ page })
    .withTags(wcagTags)
    .exclude("[data-base-ui-focus-guard]")
    .analyze();
  return results.violations.map((violation) => ({
    rule: violation.id,
    targets: violation.nodes.map((node) => node.target.join(" ")),
  }));
};

const screens: { name: string; path: string; ready: (page: Page) => Promise<void> }[] = [
  {
    name: "project slides",
    path: `/projects/${p07}?tab=slides`,
    ready: (page) => expect(page.getByTestId("slide-row").first()).toBeVisible(),
  },
  {
    name: "project tasks",
    path: `/projects/${p07}?tab=tasks`,
    ready: (page) => expect(page.getByTestId("task-row").first()).toBeVisible(),
  },
  {
    name: "my work all slides",
    path: "/my-work?tab=all",
    ready: (page) => expect(page.getByRole("table", { name: "All slides" })).toBeVisible(),
  },
  {
    name: "disagreement queue",
    path: `/tasks/${rt14}/disagreements?stage=open`,
    ready: (page) => expect(page.locator('[data-slot="queue-row"]').first()).toBeVisible(),
  },
  {
    name: "admin projects",
    path: "/admin?section=projects",
    ready: (page) => expect(page.getByRole("table").first()).toBeVisible(),
  },
  {
    name: "admin people",
    path: "/admin?section=people",
    ready: (page) => expect(page.getByRole("table").first()).toBeVisible(),
  },
];

for (const screen of screens) {
  test(`${screen.name} uses the shared table and passes axe`, async ({ page }) => {
    await page.goto(screen.path);
    await screen.ready(page);
    await expect(page.locator('[data-slot="table"]').first()).toBeVisible();
    expect(await violationsOf(page)).toEqual([]);
  });
}
