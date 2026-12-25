import { expect, type Page, test } from "./a11y.ts";
import { openLiveObjects } from "./live-viewer.ts";

test.use({ viewport: { width: 1440, height: 900 } });
test.describe.configure({ timeout: 90_000 });

const inspector = (page: Page) => page.getByTestId("stage-inspector");
const display = (page: Page) => page.getByTestId("stage-display");
const outlines = (page: Page) => page.getByTestId("review-object-outlines");
const tab = (page: Page, name: RegExp) => inspector(page).getByRole("tab", { name }).click();

async function parts(page: Page) {
  const shown = JSON.parse((await outlines(page).getAttribute("data-shown")) ?? "[]") as {
    part: string;
  }[];
  return shown.map((entry) => entry.part);
}

test("the width, the colour choice and the score cutoff reach the review objects, and the cutoff keeps every row in the list", async ({
  page,
}) => {
  await openLiveObjects(page);
  const rows = page.getByTestId("object-row");
  const listed = await rows.count();
  expect(listed).toBeGreaterThan(3);
  await tab(page, /^Display/);
  await display(page).getByRole("radio", { name: "3 px" }).click();
  await expect(outlines(page)).toHaveAttribute("data-width", "3");
  await display(page).getByRole("radio", { name: "Score", exact: true }).click();
  await expect(outlines(page)).toHaveAttribute("data-color-by", "score");
  const cutoff = display(page).getByRole("slider", { name: "Score cutoff" });
  await cutoff.focus();
  await page.keyboard.press("Home");
  await expect.poll(() => parts(page)).not.toContain("below");
  await page.keyboard.press("End");
  await expect.poll(() => parts(page)).toContain("below");
  await tab(page, /^Objects/);
  await expect(rows).toHaveCount(listed);
});

test("the Confidence choice of the Display tab shows on the open object as a number, a colour or not at all", async ({
  page,
}) => {
  await openLiveObjects(page, "&object=T5");
  const answer = inspector(page).locator('[data-slot="ai-answer"]');
  await expect(answer).toHaveAttribute("data-certainty", "number");
  for (const [name, form] of [
    ["Color", "color"],
    ["Hidden", "hidden"],
    ["Number", "number"],
  ] as const) {
    await tab(page, /^Display/);
    await display(page)
      .getByRole("radiogroup", { name: "Confidence" })
      .getByRole("radio", { name, exact: true })
      .click();
    await tab(page, /^Objects/);
    await expect(answer).toHaveAttribute("data-certainty", form);
    await expect(answer.locator('[data-slot="certainty"]')).toHaveCount(form === "hidden" ? 0 : 1);
  }
});

test("a result set that is switched on draws on the slide and leaves it again", async ({
  page,
}) => {
  await openLiveObjects(page, "&tab=display", "attached");
  const cells = page.getByTestId("result-set-cells");
  const toggle = page.getByTestId("result-set-toggle").first().getByRole("switch");
  await expect(toggle).not.toBeChecked();
  await expect(cells).toHaveCount(0);
  await toggle.click();
  await expect(toggle).toBeChecked();
  await expect(cells).toHaveAttribute("data-cells", /^[1-9]/);
  await toggle.click();
  await expect(toggle).not.toBeChecked();
  await expect(cells).toHaveCount(0);
});
