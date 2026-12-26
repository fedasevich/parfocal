import { expect, type Page, test } from "./a11y.ts";

const p07 = "00000000-0000-4000-8003-000000000007";
const resultId = "00000000-0000-4000-8099-000000000003";
const file = "tumor_090.tif";

const reading = (
  scale: string,
  example: number | null,
  places: string[],
  count = places.length,
) => ({
  scale,
  example,
  out_of_range: count,
  places,
});

const scaleProblem = (code: string, message: string, question: Record<string, unknown>) => ({
  code,
  message,
  count: 7,
  places: [],
  names: [],
  guess: null,
  guesses: [],
  scale_question: question,
});

const rows = [2, 3, 4, 5, 6].map((row) => `row ${row}: 8${row}`);

const problems = {
  upload_id: resultId,
  readable: 9,
  problems: [
    scaleProblem("scores-scale", "These scores are outside 0 to 1. Choose how to read them.", {
      place: "row 2",
      value: 87,
      readings: [reading("percent", 0.87, []), reading("unit", null, rows, 7)],
    }),
    scaleProblem(
      "probabilities-scale",
      "These class probabilities are outside 0 to 1. Choose how to read them.",
      {
        place: "feature 2",
        value: 60,
        readings: [
          reading("unit", null, ["feature 2: Tumor 60, Stroma 150"]),
          reading("percent", 0.6, ["feature 2: Stroma 150"]),
        ],
      },
    ),
  ],
};

type Fake = { chosen: unknown[] };

async function importFromLink(page: Page) {
  await page.addInitScript(
    ({ id, found }) => {
      (window as unknown as { __parfocalFake: unknown }).__parfocalFake = {
        statuses: {
          [id]: { kind: "result", status: "waiting", reason: "needs-choices", message: "Choose" },
        },
        problems: found,
        chosen: [],
        left: [],
      };
    },
    { id: resultId, found: problems },
  );
  await page.goto(`/projects/${p07}/upload`);
  await page.getByRole("radio", { name: "From a link or storage" }).click();
  const panel = page.getByTestId("link-import");
  await panel.getByLabel("Address").fill("https://data.example.org/scans/");
  await panel.getByRole("button", { name: "Check" }).click();
  await expect(panel.getByLabel(`Include ${file}`)).toBeChecked();
  await panel.getByRole("button", { name: /^Import \d+ slides$/ }).click();
  return panel;
}

test("an import from a link asks how to read percent scores and class probabilities", async ({
  page,
}) => {
  const panel = await importFromLink(page);
  const zones = panel.getByTestId("upload-problem");
  const scores = zones.filter({ hasText: "These scores are outside 0 to 1" });
  const percent = scores.getByRole("radio", { name: "Percent" });
  await expect(percent).toBeChecked({ timeout: 20_000 });
  await expect(scores.getByRole("radio")).toHaveCount(2);
  await expect(scores.getByRole("radio").first()).toHaveAccessibleName("Percent");
  await expect(scores).toContainText("87 in row 2 becomes 0.87");
  await expect(scores).toContainText("87 in row 2 is out of range");
  await expect(scores).toContainText("Every value is in range.");

  await scores.getByRole("radio", { name: "0 to 1" }).click();
  await expect(scores.getByTestId("out-of-range")).toContainText("7 objects out of range");
  await expect(scores.getByTestId("out-of-range")).toContainText("row 2: 82");
  await expect(scores.getByTestId("out-of-range")).toContainText("and 2 more");
  if (process.env["PARFOCAL_SHOT"]) {
    await page.screenshot({ path: process.env["PARFOCAL_SHOT"], fullPage: true });
  }
  await percent.click();
  await scores.getByRole("button", { name: "Use this choice" }).click();
  await expect(panel.getByTestId("upload-fixed")).toContainText("Read as percent");

  const shares = zones.filter({ hasText: "These class probabilities are outside 0 to 1" });
  await expect(shares.getByRole("radio", { name: "0 to 1" })).toBeChecked();
  await shares.getByRole("radio", { name: "Percent" }).click();
  await expect(shares.getByTestId("out-of-range")).toContainText("feature 2: Stroma 150");
  await expect(panel.getByTestId("import-result")).toBeDisabled();
  await shares.getByRole("button", { name: "Use this choice" }).click();
  await panel.getByTestId("import-result").click();

  await expect
    .poll(() =>
      page.evaluate(() => (window as unknown as { __parfocalFake: Fake }).__parfocalFake.chosen),
    )
    .toEqual([
      {
        score_default: "none",
        score_scale: "percent",
        probability_scale: "percent",
        unclassified_class_id: null,
        class_mappings: [],
      },
    ]);
  await expect(zones).toHaveCount(0);
});
