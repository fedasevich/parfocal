import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "./a11y.ts";

const rt14 = "00000000-0000-4000-8007-000000000014";
const url = (scene: string) => `/tasks/${rt14}/evaluation?scene=${scene}`;

const wcagTags = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22a", "wcag22aa"];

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

test("the seeded report shows its header, pages and the sentinel node blocks", async ({ page }) => {
  await page.goto(url("report"));
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Round 2");
  await expect(page.getByText("Research output").first()).toBeVisible();
  await expect(page.getByText(/Evaluation v1 · signed/).first()).toBeVisible();
  await expect(page.getByText(/· 3 pages/)).toBeVisible();
  await expect(page.getByRole("article")).toHaveCount(3);

  const first = page.getByRole("article", { name: "Page 1 of 3" });
  await expect(first.getByRole("heading", { name: "Why reviewers disagreed" })).toBeVisible();
  await expect(first.getByText("Cells agreed")).toBeVisible();

  const matrix = first.locator('[data-slot="confusion-matrix"]');
  await expect(matrix.getByText("The AI said", { exact: true })).toBeVisible();
  await expect(matrix.getByText("Consensus of the reviewers", { exact: true })).toBeVisible();

  const counts = await first
    .locator('[data-slot="count-bars"]')
    .first()
    .locator("span.font-mono")
    .allTextContents();
  const numbers = counts.map(Number);
  expect(numbers.length).toBeGreaterThan(1);
  expect(numbers).toEqual([...numbers].sort((a, b) => b - a));

  const worst = page
    .getByRole("article", { name: "Page 2 of 3" })
    .locator('[data-slot="report-objects-table"]');
  const headers = await worst.locator("thead th").allTextContents();
  expect(headers.length).toBeGreaterThan(3);
  expect(headers.slice(3).every((name) => name.trim().length > 0)).toBe(true);
});

test("a change after sign-off flags the report and is listed at the end", async ({ page }) => {
  await page.goto(url("report"));
  await expect(page.getByText("Changed after sign-off · 1 change", { exact: true })).toBeVisible();
  const first = page.getByRole("article", { name: "Page 1 of 3" });
  await expect(
    first.getByText(/Changed after sign-off · 1 change listed at the end/),
  ).toBeVisible();
  const logged = page.getByRole("row", { name: /T4 on A1/ });
  await expect(logged).toContainText("disagree changed to not sure");
  await expect(logged).toContainText("second look with the CK slide");
});

test("the side panel offers the template, the report and the data files apart", async ({
  page,
}) => {
  await page.goto(url("report"));
  const side = page.getByRole("complementary");
  await expect(page.getByRole("combobox", { name: "Template" })).toBeVisible();
  await expect(page.getByRole("combobox", { name: "Format" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Preview the PDF" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Arrange blocks and format" })).toBeVisible();
  await expect(side.getByRole("button", { name: "Report", exact: true })).toBeVisible();
  await expect(side.getByRole("button", { name: "Data files", exact: true })).toBeVisible();
  await expect(side.getByRole("button", { name: "Download the PDF" })).toBeVisible();
  await expect(side.getByTestId("data-files").getByRole("listitem")).toHaveCount(5);
});

test("comparing with a second task puts its numbers next to this one", async ({ page }) => {
  await page.goto(url("report"));
  await page.getByRole("button", { name: /Compare and share/ }).click();
  await page.getByRole("button", { name: /Compare with RT-15/ }).click();
  const block = page.locator('[data-kind="comparison"]');
  await expect(block).toBeVisible();
  const table = block.locator('[data-slot="comparison"] table');
  await expect(table.getByRole("columnheader")).toHaveText([
    "Measure",
    "RT-14, CAMELYON tumor model v1.0",
    "RT-15, PathoSAM v1.2",
    "Change",
  ]);
  const sensitivity = table.getByRole("row", { name: /Sensitivity, regions/ });
  await expect(sensitivity.getByRole("cell")).toHaveText([
    "Sensitivity, regions",
    "0.92",
    "0.84",
    "-0.08",
  ]);
  const cells = table.getByRole("row", { name: /Cells agreed/ });
  await expect(cells.getByRole("cell")).toHaveText([
    "Cells agreed with the AI",
    "91%",
    "87%",
    "-4 points",
  ]);
  await expect(block).toContainText("Change is RT-15 minus RT-14.");
});

test("every side panel fold fits the panel, long compare names wrap", async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 800 });
  await page.goto(url("report"));
  const side = page.getByRole("complementary");
  for (const title of ["Compare and share", "Score another model"]) {
    await side.getByRole("button", { name: new RegExp(title) }).click();
  }
  await expect(side.getByRole("button", { name: /Compare with RT-15/ })).toBeVisible();
  const spill = await side.evaluate((aside) => {
    const box = aside.getBoundingClientRect();
    const out = [...aside.querySelectorAll("button, a, input, [role=combobox]")]
      .map((node) => ({ node, rect: node.getBoundingClientRect() }))
      .filter(({ rect }) => rect.width > 1 && rect.height > 1)
      .filter(({ rect }) => rect.left < box.left - 0.5 || rect.right > box.right + 0.5)
      .map(
        ({ node, rect }) =>
          `${node.tagName} ${node.textContent?.slice(0, 30)} ${Math.round(rect.left - box.left)} ${Math.round(rect.right - box.right)}`,
      );
    return { scroll: aside.scrollWidth - aside.clientWidth, out };
  });
  expect(spill).toEqual({ scroll: 0, out: [] });
});

const titlesOn = (page: Page, name: string) =>
  page
    .getByRole("article", { name })
    .locator("[data-kind]")
    .evaluateAll((nodes) => nodes.map((node) => node.getAttribute("data-title")));

test("the pages split the blocks the way the PDF does", async ({ page }) => {
  await page.goto(url("report"));
  await expect(page.locator('[data-kind="worst-objects"]')).toBeVisible();
  expect(await titlesOn(page, "Page 1 of 3")).toEqual([
    "Results",
    "Cell types, AI against the consensus",
    "Why reviewers disagreed",
    "Opinion answers",
  ]);
  expect(await titlesOn(page, "Page 2 of 3")).toEqual(["Objects, worst first", "Methods"]);
  expect(await titlesOn(page, "Page 3 of 3")).toEqual([]);
  const second = page.getByRole("article", { name: "Page 2 of 3" });
  await expect(second.getByRole("heading", { name: "Signature" })).toBeVisible();
  await expect(second.locator('[data-slot="report-header"]')).toContainText("Evaluation report");
  const third = page.getByRole("article", { name: "Page 3 of 3" });
  await expect(third.getByRole("heading", { name: "Appendix: objects" })).toBeVisible();
  const half = page.locator('[data-kind="disagreement-reasons"]');
  await expect(half).toHaveClass(/col-span-1/);
});

const catalogueButton = (page: Page, name: string) =>
  page
    .getByRole("complementary", { name: "Block catalogue" })
    .locator("button")
    .filter({ has: page.getByText(name, { exact: true }) });

test("arranging adds, moves, removes and sets blocks, then the report and PDF follow", async ({
  page,
}) => {
  await page.goto(url("arrange"));
  await expect(page.getByRole("complementary", { name: "Block catalogue" })).toBeVisible();
  const before = await page.locator("[data-slot='report-editor'] [aria-label^='Block ']").count();
  await catalogueButton(page, "Text").click();
  await expect(page.locator("[data-slot='report-editor'] [aria-label^='Block ']")).toHaveCount(
    before + 1,
  );
  await page.getByRole("textbox", { name: "Text" }).fill("Written for this task only.");
  await page.getByRole("button", { name: "Move up" }).first().click();
  await page
    .getByRole("group", { name: /^Block 1,/ })
    .locator("button[aria-pressed]")
    .click();
  await page.getByRole("button", { name: "Remove" }).first().click();
  await expect(page.locator("[data-slot='report-editor'] [aria-label^='Block ']")).toHaveCount(
    before,
  );
  await page.getByRole("button", { name: "Save for this task" }).click();
  await expect(
    page.getByRole("status").filter({ hasText: "Arranged for this task" }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Arrange blocks and format" })).toBeVisible();
  await expect(
    page.locator('[data-kind="text"]').filter({ hasText: "Written for this task only." }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Preview the PDF" }).click();
  await expect(page.getByRole("img", { name: "Page 1 of the report" })).toBeVisible();
});

test("a comparison block is set to another task and the PDF names it", async ({ page }) => {
  await page.goto(url("arrange"));
  await catalogueButton(page, "Compare two result sets").click();
  await page.getByRole("combobox", { name: "Compare with task" }).click();
  const option = page.getByRole("option").nth(1);
  const label = (await option.textContent()) ?? "";
  const code = label.split(",")[0]?.trim() ?? "";
  expect(code).not.toBe("");
  await option.click();
  await page.getByRole("button", { name: "Save for this task" }).click();
  await expect(
    page.getByRole("status").filter({ hasText: "Arranged for this task" }),
  ).toBeVisible();
  const preview = page.waitForResponse((response) =>
    response.url().includes("/evaluation/preview"),
  );
  await page.getByRole("button", { name: "Preview the PDF" }).click();
  const body = (await (await preview).json()) as { pages: string[] };
  expect(body.pages.join("")).toContain(`Compared with ${code}`);
});

test("an arrangement is offered to the library as a new template", async ({ page }) => {
  await page.goto(url("arrange"));
  await page.getByRole("tab", { name: "Page and format" }).click();
  await page.getByRole("textbox", { name: "Name if saved as a template" }).fill("Lab layout");
  await page.getByRole("button", { name: "Save as template" }).click();
  await expect(page.getByText("Offered to the library as Lab layout")).toBeVisible();
});

test("a researcher without admin rights offers the arrangement to an admin", async ({ page }) => {
  await page.goto(`${url("arrange")}&as=AK`);
  await page.getByRole("tab", { name: "Page and format" }).click();
  await expect(page.getByRole("button", { name: "Save as template" })).toHaveCount(0);
  await page.getByRole("textbox", { name: "Name if saved as a template" }).fill("Lab layout");
  await page.getByRole("button", { name: "Offer to an admin" }).click();
  await expect(page.getByText("Offered Lab layout to the admins")).toBeVisible();
});

for (const scene of ["report", "arrange", "view=pdf", "retiredtpl", "exportfail"]) {
  test(`the ${scene} scene passes axe`, async ({ page }) => {
    const previewing = scene === "view=pdf";
    await page.goto(previewing ? `/tasks/${rt14}/evaluation?view=pdf` : url(scene));
    if (scene === "arrange") {
      await expect(page.getByRole("complementary", { name: "Block catalogue" })).toBeVisible();
    } else {
      await expect(page.getByRole("article").first()).toBeVisible();
    }
    if (previewing) {
      await expect(page.getByRole("img", { name: "Page 1 of the report" })).toBeVisible();
    }
    await page.evaluate(() =>
      Promise.race([
        Promise.allSettled(document.getAnimations().map((animation) => animation.finished)),
        new Promise((resolve) => setTimeout(resolve, 1500)),
      ]),
    );
    expect(await violationsOf(page)).toEqual([]);
  });
}

test("an unaided against aided block is added and counts how answers changed", async ({ page }) => {
  await page.goto(url("arrange"));
  await expect(page.getByRole("complementary", { name: "Block catalogue" })).toBeVisible();
  await catalogueButton(page, "Unaided against aided answers").click();
  await page.getByRole("button", { name: "Save for this task" }).click();
  await expect(
    page.getByRole("status").filter({ hasText: "Arranged for this task" }),
  ).toBeVisible();
  const block = page.locator('[data-kind="first-read-changes"]');
  await expect(block).toBeVisible();
  await expect(block.getByRole("columnheader", { name: "Stayed" })).toBeVisible();
  await expect(block.getByRole("columnheader", { name: "Changed share" })).toBeVisible();
  await expect(block).toContainText("No tumour");
  await expect(block).toContainText("2 raised, 1 lowered");
  await expect(block).toContainText("2 to Macrometastasis");
});
