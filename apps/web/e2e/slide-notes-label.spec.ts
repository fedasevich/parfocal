import { expect, type Page, test } from "./a11y.ts";

const p07 = "00000000-0000-4000-8003-000000000007";
const tumor044 = "00000000-0000-4000-8005-000000000005";
const annotateTask = "00000000-0000-4000-8007-000000000021";
const notesLine = "Slide notes, shared with the project, not training data";

test.use({ viewport: { width: 1440, height: 900 } });
test.describe.configure({ timeout: 90_000 });

async function openAnnotate(page: Page, search: string) {
  await page.goto(`/projects/${p07}/slides/${tumor044}${search}`);
  await expect(page.getByTestId("slide-stage")).toHaveAttribute("data-state", "ready", {
    timeout: 25_000,
  });
  await page.getByTestId("mode-switch").getByRole("radio", { name: "Annotate" }).click();
  await expect(page.getByTestId("slide-stage")).toHaveAttribute("data-workspace", "annotate");
}

test("Annotate without a task names the layer Slide notes, not training data", async ({ page }) => {
  await openAnnotate(page, "?tab=display");
  await expect(page.getByTestId("layers-panel")).toBeVisible();
  const label = page.getByTestId("layers-slide-notes");
  await expect(label).toHaveText(notesLine);
  await expect(label).toHaveAttribute("title", /They are not training data/);
});

test("the slide export menu without a task says the file is not a signed off dataset", async ({
  page,
}) => {
  await openAnnotate(page, "");
  await page.getByTestId("export-menu").click();
  await expect(page.getByTestId("export-not-dataset")).toContainText(
    "These files are not a signed off dataset",
  );
  await expect(page.getByTestId("export-geojson")).toBeVisible();
  await expect(page.getByTestId("export-dataset-page")).toHaveCount(0);
});

test("inside an annotate task the layers panel keeps the task layer and the export menu keeps its dataset items", async ({
  page,
}) => {
  await page.goto(`/projects/${p07}/slides/${tumor044}?task=${annotateTask}&tab=display&as=DH`);
  await expect(page.getByTestId("slide-stage")).toHaveAttribute("data-state", "ready", {
    timeout: 25_000,
  });
  await expect(page.getByTestId("layers-panel")).toBeVisible();
  await expect(page.getByTestId("layers-slide-notes")).toHaveCount(0);
  await page.getByTestId("export-menu").click();
  await expect(page.getByTestId("export-not-dataset")).toHaveCount(0);
  await expect(page.getByTestId("export-dataset-page")).toBeVisible();
});
