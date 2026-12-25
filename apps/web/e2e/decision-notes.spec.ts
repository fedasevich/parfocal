import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "./a11y.ts";

const rt14 = "00000000-0000-4000-8007-000000000014";
const p07 = "00000000-0000-4000-8003-000000000007";
const a1 = "00000000-0000-4000-8005-000000000001";
const daniel = "00000000-0000-4000-8001-000000000009";

test.use({ viewport: { width: 1280, height: 900 } });

const answers = (page: Page, object: string) =>
  page.getByRole("group", { name: `Your answer on ${object}` });
const field = (page: Page, object: string) =>
  page.getByRole("textbox", { name: `Note on your decision for ${object}` });

const goInApp = (page: Page, url: string) =>
  page.evaluate((target) => {
    window.history.pushState({}, "", target);
    window.dispatchEvent(new PopStateEvent("popstate"));
  }, url);

test("a note with a quick reason and a mention saves on Enter and reaches the Comments tab and the adjudicator", async ({
  page,
}) => {
  test.setTimeout(90_000);
  const slide = `/projects/${p07}/slides/${a1}?task=${rt14}`;
  await page.goto(`${slide}&mode=guided&object=T5`);
  const objects = page.getByTestId("stage-review-objects");
  await expect(objects).toHaveAttribute("data-ready", "true", { timeout: 25_000 });
  await answers(page, "T5")
    .getByRole("button", { name: /Disagree/ })
    .click();
  await expect(page.getByText("You disagree with the AI on T5")).toBeVisible();

  await page.keyboard.press("Shift+N");
  await expect(field(page, "T5")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(field(page, "T5")).toHaveCount(0);

  await page.keyboard.press("Shift+N");
  const results = await new AxeBuilder({ page }).include("[data-slot=note-editor]").analyze();
  expect(results.violations).toEqual([]);
  await page
    .getByTestId("stage-object-notes")
    .getByRole("button", { name: "Boundary is off" })
    .click();
  await field(page, "T5").pressSequentially("Runs past the fold @Dan");
  await expect(page.getByRole("listbox", { name: "Mention someone" })).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(field(page, "T5")).toHaveValue(/Runs past the fold @Daniel Hruška $/);
  await field(page, "T5").pressSequentially("worth a second look");
  const put = page.waitForRequest(
    (request) =>
      request.method() === "PUT" &&
      request.url().includes("/decisions/T5") &&
      (request.postData() ?? "").includes("worth a second look"),
  );
  await page.keyboard.press("Enter");
  expect((await put).postDataJSON()).toMatchObject({
    note: `Runs past the fold @[${daniel}] worth a second look`,
    reasons: ["boundary_off"],
  });
  await expect(field(page, "T5")).toHaveCount(0);

  await goInApp(page, `${slide}&mode=review&object=T5&tab=comments`);
  const notes = page.getByRole("region", { name: "Decision notes on T5" });
  await expect(notes).toContainText("Note on decision: Disagree");
  await expect(notes).toContainText("Runs past the fold @Daniel Hruška worth a second look");

  await goInApp(page, `/tasks/${rt14}/adjudicate`);
  await page.getByRole("button", { name: /^T5, / }).click();
  const quote = page.locator("[data-slot=quoted-note]", { hasText: "worth a second look" });
  await expect(quote).toContainText("@Daniel Hruška");
  await expect(page.getByText("Reviewer B", { exact: true })).toBeVisible();
  await expect(page.getByText("Reviewers stay anonymous to you")).toBeVisible();
});

test("a mention in another reviewer's note opens from the bell on the note in the Comments tab", async ({
  page,
}) => {
  await page.goto("/?as=DH");
  await page.getByRole("button", { name: /^Notifications/ }).click();
  const panel = page.getByRole("dialog", { name: "Notifications" });
  await panel
    .getByTestId("notification")
    .filter({ hasText: "Simona Marková mentioned you in a note" })
    .getByRole("button", { name: "Open the note" })
    .click();
  await expect(page).toHaveURL(
    /\/slides\/[0-9a-f-]+\?task=[0-9a-f-]+&object=T5&tab=comments&as=DH$/,
  );
  const notes = page.getByRole("region", { name: "Decision notes on T5" });
  await expect(notes).toContainText("Note on decision: Disagree");
  await expect(notes).toContainText("Runs past the fold, @Daniel Hruška worth a look");
  await expect(notes.getByRole("button", { name: "Edit" })).toHaveCount(0);
});
