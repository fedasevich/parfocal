import { expect, type Page, test } from "./a11y.ts";

const p07 = "00000000-0000-4000-8003-000000000007";
const annotateTask = "00000000-0000-4000-8007-000000000021";
const withResults = "00000000-0000-4000-8005-000000000005";

test.use({ viewport: { width: 1440, height: 900 } });

async function openSlide(page: Page, extra = "") {
  await page.goto(
    `/projects/${p07}/slides/${withResults}?task=${annotateTask}&tab=objects&as=DH${extra}`,
  );
  const stage = page.getByTestId("slide-stage");
  await expect(stage).toHaveAttribute("data-state", "ready", { timeout: 20_000 });
  await expect(stage).toHaveAttribute("data-annotations", "loaded");
  await expect(stage).toHaveAttribute("data-layer", "shared");
  return stage;
}

test("an owner corrects a signed-off slide after giving a reason", async ({ page }) => {
  test.setTimeout(90_000);
  await openSlide(page);
  const panel = page.getByTestId("annotate-task-panel");
  await page
    .getByTestId("live-top-bar")
    .getByRole("button", { name: "Mark slide checked" })
    .click();
  await page.getByRole("button", { name: "Sign off", exact: true }).click();
  await expect(panel).toHaveAttribute("data-step", "signed-off");
  await expect(page.getByTestId("correct-slide")).toBeVisible();
  await page.getByRole("button", { name: /^C2/ }).click();
  await expect(page.getByRole("button", { name: "Delete C2" })).toHaveCount(0);

  await page.getByTestId("correct-slide").click();
  const dialog = page.getByRole("dialog", { name: "Correct a signed-off slide" });
  await dialog.getByLabel("Reason").fill("too short");
  await dialog.getByRole("button", { name: "Start correcting" }).click();
  await expect(dialog).toBeVisible();
  await dialog.getByLabel("Reason").fill("C2 was marked on the wrong cell");
  await dialog.getByRole("button", { name: "Start correcting" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByTestId("correcting-note")).toBeVisible();
  await expect(page.getByTestId("correct-slide")).toHaveCount(0);

  await page.getByRole("button", { name: /^C2/ }).click();
  await page.getByRole("button", { name: "Delete C2" }).click();
  await expect(page.getByRole("button", { name: /^C2/ })).toHaveAttribute(
    "data-origin",
    "ai-edited",
  );
  await expect(page.getByTestId("ai-object")).toHaveCount(5);

  await page.reload();
  await expect(page.getByTestId("slide-stage")).toHaveAttribute("data-annotations", "loaded", {
    timeout: 20_000,
  });
  await expect(page.getByRole("button", { name: /^C2/ })).toHaveAttribute(
    "data-origin",
    "ai-edited",
  );
  await expect(page.getByTestId("correct-slide")).toBeVisible();
});

test("guided check reaches objects past the first thousand", async ({ page }) => {
  test.setTimeout(90_000);
  await openSlide(page, "&bigAi=1005");
  const guide = page.getByTestId("guided-check");
  await page.keyboard.press("Shift+G");
  await expect(guide).toHaveAttribute("data-current", "C1001", { timeout: 20_000 });
  await expect(guide).toHaveAttribute("data-left", "5");
  await page.keyboard.press("d");
  await expect(guide).toHaveAttribute("data-current", "C1002");
  await expect(guide).toHaveAttribute("data-left", "4");
});
