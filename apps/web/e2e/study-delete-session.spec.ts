import { expect, test } from "./a11y.ts";

test.use({ viewport: { width: 1440, height: 900 } });

const storeKey = "parfocal.fake.study-runs";
const sessionKey = "s1-1763900000001";

test("deleting a session removes its row from the console", async ({ page }) => {
  await page.goto("/study/console");
  await page.evaluate(
    async ({ key, session }) => {
      const stream = new Blob([JSON.stringify({ id: session, participant: "P-GONE", round: 5 })])
        .stream()
        .pipeThrough(new CompressionStream("gzip"));
      const bytes = new Uint8Array(await new Response(stream).arrayBuffer());
      localStorage.setItem(
        key,
        JSON.stringify({
          sessions: [
            {
              session_key: session,
              participant: "P-GONE",
              round: 5,
              dry_run: false,
              answers_gz: btoa(String.fromCharCode(...bytes)),
              updated_at: new Date().toISOString(),
            },
          ],
          parts: {},
        }),
      );
    },
    { key: storeKey, session: sessionKey },
  );
  await page.reload();

  const row = page.locator('[data-testid="study-participant-row"][data-code="P-GONE"]');
  await row.getByRole("button", { name: "Delete session" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("The whole session goes away for good");

  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(row).toBeVisible();

  await row.getByRole("button", { name: "Delete session" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Delete session" }).click();

  await expect(row).toHaveCount(0);
  const stored = await page.evaluate((key) => localStorage.getItem(key) ?? "", storeKey);
  expect(stored).not.toContain("P-GONE");
});
