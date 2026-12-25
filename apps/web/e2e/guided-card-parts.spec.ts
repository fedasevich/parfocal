import { expect, type Locator, type Page, test } from "./a11y.ts";

const p07 = "00000000-0000-4000-8003-000000000007";
const rt14 = "00000000-0000-4000-8007-000000000014";
const a1 = "00000000-0000-4000-8005-000000000001";
const shots = process.env["PARFOCAL_CARD_SHOTS"];

test.use({ viewport: { width: 1440, height: 900 } });

async function openGuided(page: Page) {
  await page.goto(`/projects/${p07}/slides/${a1}?task=${rt14}&mode=guided`);
  const panel = page.getByTestId("stage-review-objects");
  await expect(panel).toHaveAttribute("data-ready", "true", { timeout: 25_000 });
  const start = page.getByRole("button", { name: "Got it, start" });
  if (await start.isVisible()) await start.click();
  return panel;
}

const card = (page: Page) => page.getByTestId("stage-review-object");

const answers = (page: Page, object: string) =>
  page.getByRole("group", { name: `Your answer on ${object}` });

async function decideAndReturn(page: Page, panel: Locator, name: RegExp) {
  const object = (await panel.getAttribute("data-current")) ?? "";
  const dots = card(page).getByRole("group", { name: "Objects" });
  const dot = (await dots.locator('[aria-current="true"]').getAttribute("aria-label")) ?? "";
  await answers(page, object).getByRole("button", { name }).first().click();
  await expect(panel).not.toHaveAttribute("data-current", object);
  await dots.getByRole("button", { name: dot, exact: true }).click();
  await expect(panel).toHaveAttribute("data-current", object);
  return object;
}

async function shoot(page: Page, state: string) {
  if (shots === undefined) return;
  await card(page).screenshot({ path: `${shots}/${state}.png`, animations: "disabled" });
}

const part = (page: Page, name: string) => card(page).locator(`[data-part="${name}"]`);

async function expectParts(page: Page, parts: string[]) {
  await expect(card(page).locator("[data-part]")).toHaveCount(parts.length);
  for (const [index, name] of parts.entries()) {
    await expect(card(page).locator("[data-part]").nth(index)).toHaveAttribute("data-part", name);
  }
}

async function expectWhere(page: Page) {
  const where = part(page, "where");
  await expect(where.getByText(/^Object \d+ of \d+ on this slide$/)).toBeVisible();
  await expect(where.getByRole("group", { name: "Objects" })).toBeVisible();
}

async function expectMovingOn(page: Page) {
  const moving = part(page, "moving");
  await expect(moving.getByRole("button", { name: /^Previous/ })).toBeVisible();
  await expect(moving.getByRole("button", { name: /^Next|Skip for now/ })).toHaveClass(
    /\bbg-accent-fill\b/,
  );
  await expect(moving.getByRole("button", { name: /^Previous/ })).not.toHaveClass(
    /\bbg-accent-fill\b/,
  );
}

test("an undecided object shows where you are, the three answers, the fixes and moving on", async ({
  page,
}) => {
  test.setTimeout(90_000);
  const panel = await openGuided(page);
  const object = (await panel.getAttribute("data-current")) ?? "";
  await shoot(page, "undecided");
  await expectParts(page, ["where", "ai", "decision", "fix", "moving"]);
  await expectWhere(page);
  await expect(part(page, "ai").getByText(/^\d+% sure$/)).toBeVisible();
  await expect(part(page, "decision").getByText("Your decision")).toBeVisible();
  await expect(answers(page, object)).toBeVisible();
  await expect(part(page, "decision").getByTestId("decision-row")).toHaveCount(0);
  await expectMovingOn(page);
});

test("an agreed object shows the decision with Change, why and moving on", async ({ page }) => {
  test.setTimeout(90_000);
  const panel = await openGuided(page);
  const object = await decideAndReturn(page, panel, /^Agree/);
  await shoot(page, "agree");
  await expectParts(page, ["where", "ai", "decision", "why", "fix", "moving"]);
  await expectWhere(page);
  const row = part(page, "decision").getByTestId("decision-row");
  await expect(row).toHaveAttribute("data-decision", "agree");
  await expect(row.getByText("Agree", { exact: true })).toBeVisible();
  await expect(answers(page, object)).toHaveCount(0);
  await expect(part(page, "why").getByRole("button", { name: /Add a note/ })).toBeVisible();
  await expectMovingOn(page);
  await row.getByRole("button", { name: "Change", exact: true }).click();
  await expect(answers(page, object)).toBeVisible();
  await expect(
    answers(page, object)
      .getByRole("button", { name: /^Agree/ })
      .first(),
  ).toHaveAttribute("aria-pressed", "true");
});

test("an unsure object shows the decision with Change, why and moving on", async ({ page }) => {
  test.setTimeout(90_000);
  const panel = await openGuided(page);
  await decideAndReturn(page, panel, /^Not sure/);
  await shoot(page, "unsure");
  await expectParts(page, ["where", "ai", "decision", "why", "fix", "moving"]);
  await expectWhere(page);
  const row = part(page, "decision").getByTestId("decision-row");
  await expect(row).toHaveAttribute("data-decision", "unsure");
  await expect(row.getByRole("button", { name: "Change", exact: true })).toBeVisible();
  await expect(
    part(page, "why").getByRole("button", { name: /Add a note|Decision notes/ }),
  ).toBeVisible();
  await expectMovingOn(page);
});

test("a disagreed object shows the decision, the reasons, the optional fix and moving on", async ({
  page,
}) => {
  test.setTimeout(90_000);
  const panel = await openGuided(page);
  const object = (await panel.getAttribute("data-current")) ?? "";
  await answers(page, object)
    .getByRole("button", { name: /Disagree/ })
    .first()
    .click();
  await expect(panel.getByText(`You disagree with the AI on ${object}`)).toBeVisible();
  await shoot(page, "disagree");
  await expectParts(page, ["where", "ai", "decision", "why", "fix", "moving"]);
  await expectWhere(page);
  const row = part(page, "decision").getByTestId("decision-row");
  await expect(row).toHaveAttribute("data-decision", "disagree");
  const why = part(page, "why");
  for (const label of [
    "Not tumor",
    "Boundary is off",
    "Two regions, not one",
    "Artefact or fold",
  ]) {
    await expect(why.getByRole("button", { name: label })).toBeVisible();
  }
  await expect(why.getByRole("button", { name: /Decision notes|Add a note/ })).toBeVisible();
  const fix = part(page, "fix");
  await expect(fix.getByText("Fix it yourself, optional")).toBeVisible();
  await expect(fix.getByRole("button", { name: "Edit shape" })).toBeVisible();
  await expect(fix.getByRole("button", { name: "Change the type" })).toBeVisible();
  await expectMovingOn(page);
  await row.getByRole("button", { name: "Change", exact: true }).click();
  await expect(answers(page, object)).toBeVisible();
  await expect(
    answers(page, object)
      .getByRole("button", { name: /Disagree/ })
      .first(),
  ).toHaveAttribute("aria-pressed", "true");
});
