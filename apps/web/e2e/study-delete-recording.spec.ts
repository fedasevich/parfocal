import { expect, type Page, test } from "./a11y.ts";

test.use({ viewport: { width: 1440, height: 900 } });

const storeKey = "parfocal.fake.study-runs";
const sessionKey = "s1-1763900000000";
const events = [
  { t: 1, k: "task", taskId: "open-case", edge: "start" },
  { t: 2, k: "camera", slide: "s", x: 10, y: 20, zoom: -3, w: 100, h: 80 },
];
const answers = {
  id: sessionKey,
  participant: "P-DEL",
  round: 5,
  tasks: [{ id: "open-case", success: true, durationMs: 4200, seq: 6 }],
};

async function seedRecording(page: Page) {
  await page.goto("/study/console");
  await page.evaluate(
    async ({ key, session, answersValue, eventsValue }) => {
      const pack = async (value: unknown) => {
        const stream = new Blob([JSON.stringify(value)])
          .stream()
          .pipeThrough(new CompressionStream("gzip"));
        const bytes = new Uint8Array(await new Response(stream).arrayBuffer());
        return btoa(String.fromCharCode(...bytes));
      };
      localStorage.setItem(
        key,
        JSON.stringify({
          sessions: [
            {
              session_key: session,
              participant: "P-DEL",
              round: 5,
              dry_run: false,
              answers_gz: await pack(answersValue),
              updated_at: new Date().toISOString(),
            },
          ],
          parts: { [session]: [{ seq: 1, events_gz: await pack(eventsValue) }] },
        }),
      );
    },
    { key: storeKey, session: sessionKey, answersValue: answers, eventsValue: events },
  );
  await page.reload();
}

test("deleting a recording closes its replay, hides Replay and keeps the results", async ({
  page,
}) => {
  await seedRecording(page);
  const row = page.locator('[data-testid="study-participant-row"][data-code="P-DEL"]');
  await expect(row.getByRole("button", { name: "Replay" })).toBeEnabled();

  await row.getByRole("button", { name: "Replay" }).click();
  await expect(page.getByTestId("study-replay-section")).toHaveAttribute("data-code", "P-DEL");

  await row.getByRole("button", { name: "Delete recording" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("The replay goes away for good");
  await expect(dialog).toContainText("The task results, timings and questionnaire answers stay");

  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(row.getByRole("button", { name: "Replay" })).toBeVisible();

  await row.getByRole("button", { name: "Delete recording" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Delete recording" }).click();

  await expect(row.getByTestId("study-recording-deleted")).toHaveText("Recording deleted");
  await expect(row.getByRole("button", { name: "Replay" })).toHaveCount(0);
  await expect(row.getByRole("button", { name: "Delete recording" })).toHaveCount(0);
  await expect(page.getByTestId("study-replay-section")).toHaveCount(0);

  const stored = await page.evaluate((key) => localStorage.getItem(key) ?? "", storeKey);
  expect(stored).toContain('"participant":"P-DEL"');
  expect(stored).not.toContain('"events_gz"');
});
