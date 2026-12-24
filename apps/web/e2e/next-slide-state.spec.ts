import { expect, test } from "./a11y.ts";

const p07 = "00000000-0000-4000-8003-000000000007";
const rt14 = "00000000-0000-4000-8007-000000000014";
const a1 = "00000000-0000-4000-8005-000000000001";

test.use({ viewport: { width: 1440, height: 900 } });

test("a decision note that is being written does not follow to the next slide", async ({
  page,
}) => {
  test.setTimeout(90_000);
  const resumed: { slide_id: string; object_id: string | null }[] = [];
  page.on("request", (request) => {
    if (request.method() !== "GET" && request.url().includes("resume"))
      resumed.push(request.postDataJSON() as { slide_id: string; object_id: string | null });
  });
  await page.goto(`/projects/${p07}/slides/${a1}?task=${rt14}`);
  const stage = page.getByTestId("slide-stage");
  await expect(stage).toHaveAttribute("data-state", "ready", { timeout: 20_000 });
  const row = page.locator('[data-testid="object-row"][data-object="T3"]');
  await row.getByRole("button").click();
  const card = page.getByTestId("object-foot");
  await card
    .getByRole("group", { name: "Your answer on T3" })
    .getByRole("button", { name: /Disagree/ })
    .click();
  await expect(row).toHaveAttribute("data-decision", "disagree");
  await card.getByRole("button", { name: /Add a note/ }).click();
  const field = page.getByRole("textbox", { name: "Note on your decision for T3" });
  await field.pressSequentially("Only for the first slide");
  await page.getByRole("button", { name: /% done/ }).click();
  await page
    .getByRole("dialog", { name: "Review progress" })
    .getByRole("button", { name: /Next slide/ })
    .click();
  await expect(page).not.toHaveURL(new RegExp(`slides/${a1}`));
  await expect(stage).toHaveAttribute("data-state", "ready", { timeout: 20_000 });
  await page.waitForTimeout(1000);
  await expect(page.getByTestId("stage-object-notes")).toHaveCount(0);
  const next = new URL(page.url()).pathname.split("/").at(-1);
  expect(resumed.filter((item) => item.slide_id === next && item.object_id === "T3")).toEqual([]);
});
