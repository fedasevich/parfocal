import { expect, test } from "./a11y.ts";
import { withResearcherRole } from "./persona.ts";

const rt14 = "00000000-0000-4000-8007-000000000014";
const a1 = "00000000-0000-4000-8005-000000000001";
const p07 = "00000000-0000-4000-8003-000000000007";

test("the greeting names the date, the tasks in progress, the mentions and the next due task", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Good afternoon, Lenka" })).toBeVisible();
  await expect(
    page.getByText("Thursday 15 October · 3 tasks in progress · 2 mentions · Round 2 due Friday"),
  ).toBeVisible();
});

test("the continue card shows the slide, the task, the position, the progress and the due date", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.getByText("Continue where you left off")).toBeVisible();
  await expect(page.getByText("RT-14", { exact: true })).toBeVisible();
  await expect(page.getByText("Round 2 · CAMELYON v1.0").first()).toBeVisible();
  await expect(page.getByText("A1 · S26-04812 · Sentinel node AI evaluation")).toBeVisible();
  await expect(page.getByText("Slide 8 of 12")).toBeVisible();
  await expect(page.getByText("48 of 55 objects decided")).toBeVisible();
  await expect(page.getByText("due Fri 23 Oct").first()).toBeVisible();
  await expect(page.getByText("Blind", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Continue ↵" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Open in the full viewer" })).toBeVisible();
});

test("Open in the full viewer lands on the same slide in the same task", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Open in the full viewer" }).click();
  await expect(page).toHaveURL(new RegExp(`/projects/${p07}/slides/${a1}\\?task=${rt14}`));
});

test("Start something has the five tiles with one line each", async ({ page }) => {
  await withResearcherRole(page);
  await page.goto("/");
  const tiles: [string, string][] = [
    ["Upload", "Slides and their AI results"],
    ["Run a model", "2 slides have no results yet"],
    ["New review task", "Hand slides out to reviewers"],
    ["Find an object", "A slide, a folder or an ID like T2·C145"],
    ["New project", "Classes and a template"],
  ];
  for (const [title, line] of tiles) {
    const tile = page.getByRole("button", { name: new RegExp(`^${title}`) }).filter({
      hasText: line,
    });
    await expect(tile).toHaveCount(1);
  }
});

test("each Start something tile goes where its line says", async ({ page }) => {
  await withResearcherRole(page);
  const goes: [string, RegExp][] = [
    ["Upload", /\/projects\/[0-9a-f-]+\/upload$/],
    ["Run a model", /\/projects\/[0-9a-f-]+\/run-model$/],
    ["New review task", /\/projects\/[0-9a-f-]+\/tasks\/new$/],
  ];
  for (const [title, url] of goes) {
    await page.goto("/");
    await page
      .getByRole("button", { name: new RegExp(`^${title}`) })
      .filter({
        hasText: /\w{4}/,
      })
      .first()
      .click();
    await expect(page).toHaveURL(url);
  }
  await page.goto("/");
  await page
    .getByRole("button", { name: /^New project/ })
    .filter({ hasText: /\w{4}/ })
    .first()
    .click();
  await expect(page.getByRole("dialog", { name: "New project" })).toBeVisible();
  await page.goto("/");
  await page.getByRole("button", { name: /^Find an object/ }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
});

test("the projects are cards with a strip of slides, the counts and the share reviewed", async ({
  page,
}) => {
  await page.goto("/");
  const cards = page.getByRole("button", { name: /result sets?/ });
  await expect(cards.first()).toContainText("Sentinel node AI evaluation");
  await expect(cards.first()).toContainText("P07 · 61 slides · 3 result sets");
  await expect(cards.first()).toContainText("+57");
  await expect(cards.first()).not.toContainText("De-identified");
  await expect(cards.first()).toContainText("62%");
  await expect(cards.nth(1)).toContainText("Lymph nodes 2026");
  await expect(cards.nth(1)).not.toContainText("Clinical");
  await expect(cards.nth(1)).toContainText("39%");
  await cards.first().click();
  await expect(page).toHaveURL(new RegExp(`/projects/${p07}(\\?.*)?$`));
});

test("the side column has the week in numbers, coming up and the announcements", async ({
  page,
}) => {
  await page.goto("/");
  const week = page.getByRole("region", { name: "This week in your projects" });
  await expect(week).toContainText("147");
  await expect(week).toContainText("81%");
  await expect(week.getByRole("button", { name: "3" })).toBeVisible();
  await week.getByRole("button", { name: "3" }).click();
  await expect(page).toHaveURL(new RegExp(`/tasks/${rt14}/disagreements`));
  await page.goBack();
  const coming = page.getByRole("region", { name: "Coming up" });
  await expect(coming).toContainText("Round 2 · CAMELYON v1.0");
  await expect(coming).toContainText("7 of 12 done · due Fri 23 Oct");
  const news = page.getByRole("region", { name: "Announcements" });
  await expect(news).toContainText("CellViT is now one of Parfocal's models");
  await expect(news).toContainText("Parfocal");
});

test("the first-week variant leads with the sample project and the checklist", async ({ page }) => {
  await page.goto("/?scene=new");
  await expect(page.getByRole("heading", { name: "Welcome to Parfocal, Lenka" })).toBeVisible();
  await expect(page.getByText("Start here")).toBeVisible();
  await expect(page.getByText("Sample", { exact: true })).toBeVisible();
  await expect(page.getByText("Nothing here counts in a real evaluation")).toBeVisible();
  const checklist = page.getByRole("region", { name: "Getting started" });
  await expect(checklist).toBeVisible();
  await expect(checklist).toContainText(/\d of \d/);
  await expect(page.getByRole("region", { name: "This week in your projects" })).toHaveCount(0);
  await page.getByRole("button", { name: "Hide the checklist" }).click();
  await expect(checklist).toBeHidden();
});

test("Continue lands on the exact slide and object the derived resume names", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Continue ↵" }).click();
  await expect(page).toHaveURL(
    ({ pathname, searchParams }) =>
      pathname.endsWith(`/slides/${a1}`) &&
      searchParams.get("object") === "T5" &&
      searchParams.get("task") === rt14 &&
      searchParams.get("mode") === "guided",
  );
  await expect(page.getByTestId("stage-review-objects")).toHaveAttribute("data-current", "T5", {
    timeout: 60_000,
  });
});

test("the activity card filters everything, mentions and jobs and opens an item", async ({
  page,
}) => {
  await page.goto("/");
  const card = page.getByRole("region", { name: "Activity" });
  await expect(card.getByTestId("activity-row").first()).toBeVisible();
  await card.getByRole("radio", { name: "Mentions" }).click();
  await expect(card.getByTestId("activity-row")).toHaveCount(2);
  await expect(card.getByText("Daniel Hruška mentioned you")).toBeVisible();
  await expect(card.getByText("Simona Marková replied")).toBeVisible();
  await card.getByRole("radio", { name: "Jobs" }).click();
  await expect(card.getByText("PathoSAM + HoVer-NeXt finished")).toBeVisible();
  await expect(card.getByText("Daniel Hruška mentioned you")).toHaveCount(0);
  await card.getByRole("radio", { name: "Everything" }).click();
  await card.getByText("Daniel Hruška mentioned you").click();
  await expect(page).not.toHaveURL(/\/$/);
});

test("a reviewed slide on a project card names its reviewers when the checkmark is hovered", async ({
  page,
}) => {
  await page.goto("/");
  const card = page.getByRole("button", { name: /^Sentinel node AI evaluation P07/ });
  const mark = card.locator('[data-slot="reviewed-mark"]').first();
  const tooltip = page.locator('[data-slot="tooltip-content"]');
  await mark.scrollIntoViewIfNeeded();
  await mark.locator("xpath=..").hover({ position: { x: 6, y: 6 } });
  await expect(mark).toBeVisible();
  await expect(tooltip).toHaveCount(0);
  await expect(async () => {
    await page.mouse.move(0, 0);
    await mark.hover();
    await expect(tooltip).toContainText("Reviewed", { timeout: 1000 });
  }).toPass();
  await expect(tooltip).toContainText("12 Oct");
  await expect(tooltip).toContainText("RT-14 · Round 2");
  await expect(tooltip).toContainText("41Agree");
  await expect(tooltip).not.toContainText("A reviewer");
  if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}.home.png` });
});

test("a reviewed slide in the slides list carries the same checkmark and tooltip", async ({
  page,
}) => {
  await page.goto(`/projects/${p07}?tab=slides`);
  const rows = page.getByTestId("slide-row");
  await expect(rows.first()).toBeVisible();
  const marks = rows.locator('[data-slot="reviewed-mark"]');
  const tooltip = page.locator('[data-slot="tooltip-content"]');
  await expect(marks.first()).toBeVisible();
  expect(await marks.count()).toBeLessThan(await rows.count());
  await expect(async () => {
    await page.mouse.move(0, 0);
    await marks.first().hover();
    await expect(tooltip).toContainText("Reviewed", { timeout: 1000 });
  }).toPass();
  await expect(tooltip).toContainText("Disagree");
  if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}.list.png` });
});
