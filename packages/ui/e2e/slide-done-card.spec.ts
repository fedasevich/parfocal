import { expect, type Page, test } from "@playwright/test";

const open = (page: Page, name: string) =>
  page.goto(
    `/iframe.html?id=patterns-app-patterns--${name}&viewMode=story&globals=a11y.manual:!true`,
  );
const card = (page: Page) => page.locator('[data-slot="slide-done-card"]');

test("the counts read in one line with the added objects", async ({ page }) => {
  await open(page, "slide-done-every-kind");
  await expect(card(page)).toContainText("Slide 8 is done");
  await expect(card(page)).toContainText(
    "55 objects checked: 38 agree, 11 disagree, 6 not sure. 1 added.",
  );
});

test("a card with open objects counts what is left", async ({ page }) => {
  await open(page, "slide-done-blockers");
  await expect(card(page)).toContainText("4 left on slide 8");
  await expect(card(page)).toContainText("51 of 55 objects checked");
});

test("the Required mark sits next to the required questions only", async ({ page }) => {
  await open(page, "slide-done-every-kind");
  const row = (text: string) => card(page).locator("[data-question]").filter({ hasText: text });
  await expect(row("How useful was the AI")).toContainText("Required");
  await expect(row("Would you sign this")).toContainText("Required");
  await expect(row("What made it hard?")).toContainText("Optional");
  await expect(row("What made it hard?")).not.toContainText("Required");
  await expect(row("Anything else?")).not.toContainText("Required");
  await expect(card(page).getByText("Required", { exact: true })).toHaveCount(2);
});

test("each question kind takes an answer and keeps it", async ({ page }) => {
  await open(page, "slide-done-every-kind");
  const scale = card(page).getByRole("radio", { name: "4" });
  await scale.click();
  await expect(scale).toBeChecked();
  const chip = card(page).getByRole("button", { name: "Faint staining" });
  await chip.click();
  await expect(chip).toHaveAttribute("aria-pressed", "true");
  const yes = card(page).getByRole("radio", { name: "Yes" });
  await yes.click();
  await expect(yes).toBeChecked();
  const text = card(page).getByRole("textbox", { name: "Anything else?" });
  await text.fill("Fold near T2");
  await expect(text).toHaveValue("Fold near T2");
  await expect(scale).toBeChecked();
});

test("every scale step carries its own label", async ({ page }) => {
  await open(page, "slide-done-every-kind");
  const scale = card(page).getByRole("radiogroup", {
    name: "How useful was the AI on this slide?",
  });
  const steps = ["1 not at all", "2 a little", "3 somewhat", "4 quite", "5 very"];
  for (const name of steps) await expect(scale.getByRole("radio", { name })).toBeVisible();
});

test("the form says what it is for and that Submit sends it", async ({ page }) => {
  await open(page, "slide-done-form");
  await expect(card(page).locator('[data-slot="form-purpose"]')).toContainText(
    "Submit sends them with your decisions",
  );
});

test("the form shows every option and marks every required question before anything is picked", async ({
  page,
}) => {
  await open(page, "slide-done-form");
  const scale = card(page).getByRole("radiogroup", {
    name: "Is the AI result acceptable for this slide?",
  });
  const steps = ["1 unusable", "2 poor", "3 needs edits", "4 good", "5 sign as is"];
  for (const name of steps) {
    await expect(scale.getByRole("radio", { name })).toBeVisible();
    await expect(scale.getByRole("radio", { name })).not.toBeChecked();
  }
  for (const name of ["None", "Missed tumor", "False tumor", "Wrong cell types", "Boundaries"]) {
    await expect(card(page).getByRole("button", { name })).toHaveAttribute("aria-pressed", "false");
  }
  for (const name of ["Yes", "No"]) {
    await expect(card(page).getByRole("radio", { name })).not.toBeChecked();
  }
  const required = card(page).locator('[data-slot="required-mark"]');
  await expect(required).toHaveCount(2);
  await expect(card(page).locator('[data-question="acceptable"]')).toContainText("Required");
  await expect(card(page).locator('[data-question="sign_as_is"]')).toContainText("Required");
  await expect(card(page).locator('[data-question="main_error"]')).toContainText("Optional");
  const missing = card(page).locator('[data-slot="still-to-answer"]');
  await expect(missing).toContainText("Still to answer");
  await expect(missing.locator("li")).toHaveText([
    /Is the AI result acceptable for this slide\?/,
    /Would you sign this without changes\?/,
  ]);
});

test("answering the required questions empties the list of what is missing", async ({ page }) => {
  await open(page, "slide-done-form");
  await card(page).getByRole("radio", { name: "4 good" }).click();
  await expect(card(page).locator('[data-slot="still-to-answer"] li')).toHaveCount(1);
  await card(page).getByRole("radio", { name: "No" }).click();
  await expect(card(page).locator('[data-slot="still-to-answer"]')).toHaveCount(0);
});

test("a picked choice is put back to no choice by a second press", async ({ page }) => {
  await open(page, "slide-done-form");
  const none = card(page).getByRole("button", { name: "None" });
  await none.click();
  await expect(none).toHaveAttribute("aria-pressed", "true");
  await none.click();
  await expect(none).toHaveAttribute("aria-pressed", "false");
});

test("at panel width every step label stays inside the form", async ({ page }) => {
  await open(page, "slide-done-form");
  const fits = await card(page).evaluate((node) => node.scrollWidth <= node.clientWidth);
  expect(fits).toBe(true);
});

test("one open object names itself on the disabled submit", async ({ page }) => {
  await open(page, "slide-done-one-blocker");
  const submit = card(page).getByRole("button", { name: /^Submit and open slide 9/ });
  await expect(submit).toBeDisabled();
  await expect(submit).toHaveAccessibleDescription(/T5 is still open/);
});

test("several blockers each get a Go to link and the question one moves focus", async ({
  page,
}) => {
  await open(page, "slide-done-blockers");
  for (const name of ["Go to T5", "Go to the cells", "Answer it"]) {
    await expect(card(page).getByRole("button", { name })).toBeVisible();
  }
  await expect(card(page).getByRole("button", { name: /^Submit and open slide 9/ })).toBeDisabled();
  await card(page).getByRole("button", { name: "Answer it" }).click();
  await expect(card(page).locator('[data-question="q1"]')).toBeFocused();
});

test("a failed submit says nothing was lost and offers Try again", async ({ page }) => {
  await open(page, "slide-done-failed");
  await expect(card(page)).toContainText(
    "The review could not be submitted. Nothing was lost, every decision is saved.",
  );
  await expect(card(page).getByRole("button", { name: /^Try again/ })).toBeEnabled();
});

test("at panel width the card fits without a sideways scroll", async ({ page }) => {
  await open(page, "slide-done-panel-width");
  await expect(card(page)).toHaveAttribute("data-panel", "true");
  const fits = await card(page).evaluate((node) => node.scrollWidth <= node.clientWidth);
  expect(fits).toBe(true);
  const submit = card(page).getByRole("button", { name: /^Submit and open slide 9/ });
  await expect(submit).toBeVisible();
  const box = await submit.boundingBox();
  expect(box?.width ?? 0).toBeLessThanOrEqual(340);
});
