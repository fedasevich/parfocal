import { expect, test } from "./a11y.ts";

const p07 = "00000000-0000-4000-8003-000000000007";
const rt14 = "00000000-0000-4000-8007-000000000014";
const a1 = "00000000-0000-4000-8005-000000000001";
const objectsViewer = `/projects/${p07}/slides/${a1}?task=${rt14}`;

test.use({ viewport: { width: 1440, height: 900 } });

test("the disagree card keeps the AI claim and confidence, and each saved reason shows once in Comments", async ({
  page,
}) => {
  await page.goto(`${objectsViewer}&mode=guided`);
  const panel = page.getByTestId("stage-review-objects");
  await expect(panel).toHaveAttribute("data-ready", "true", { timeout: 25_000 });
  const start = page.getByRole("button", { name: "Got it, start" });
  if (await start.isVisible()) await start.click();
  const object = (await panel.getAttribute("data-current")) ?? "";
  const card = page.getByTestId("stage-review-object");
  await page
    .getByTestId("inspector-objects-foot")
    .getByRole("group", { name: `Your answer on ${object}` })
    .getByRole("button", { name: /Disagree/ })
    .first()
    .click();
  const claim = card.locator('[data-part="ai"]');
  await expect(claim).toBeVisible();
  await expect(claim).toContainText(/AI says|Drawn outline/);
  await expect(claim).toContainText(/\d+%/);
  await expect(card.getByText(`You disagree with the AI on ${object}`)).toBeVisible();

  await card.getByRole("button", { name: "Boundary is off" }).click();
  await card.getByRole("button", { name: "Not tumor" }).click();
  await card.getByRole("button", { name: /Add a note|Decision notes/ }).click();
  const field = page.getByRole("textbox", { name: `Note on your decision for ${object}` });
  await field.pressSequentially("Runs past the fold");
  await page.keyboard.press("Enter");
  await expect(field).toHaveCount(0);

  const comments = page.getByTestId("stage-comments").or(page.getByTestId("stage-object-notes"));
  await expect(comments.first()).toBeVisible();
  const inspector = page.getByRole("tabpanel").filter({ has: comments.first() });
  await expect(inspector.getByText(/Boundary is off, Not tumor/)).toHaveCount(1);
  await expect(inspector.getByText(/Not tumor/)).toHaveCount(1);
  await expect(inspector.getByText(/Runs past the fold/)).toHaveCount(1);
});
