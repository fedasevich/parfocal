import { expect, test } from "./telemetry-capture.ts";

const p07 = "00000000-0000-4000-8003-000000000007";
const p03 = "00000000-0000-4000-8003-000000000003";

test("an owner writes the project protocol and it is kept", async ({ page }) => {
  await page.goto(`/projects/${p03}?tab=settings`);
  const zone = page.getByTestId("project-protocol");
  const box = zone.getByRole("textbox", { name: "Protocol" });
  const save = zone.getByRole("button", { name: "Save protocol" });
  await expect(save).toBeDisabled();
  await box.fill("Aim: compare two models.\nMethods: two reviewers per slide.");
  const sent: Record<string, unknown>[] = [];
  page.on("request", (request) => {
    if (request.method() === "PATCH") sent.push(request.postDataJSON() as Record<string, unknown>);
  });
  await save.click();
  await expect
    .poll(() => sent)
    .toEqual([{ protocol: "Aim: compare two models.\nMethods: two reviewers per slide." }]);
  await page.reload();
  await expect(
    page.getByTestId("project-protocol").getByRole("textbox", { name: "Protocol" }),
  ).toHaveValue("Aim: compare two models.\nMethods: two reviewers per slide.");
});

test("a result set is renamed and noted from the slide list", async ({ page }) => {
  await page.goto(`/projects/${p07}`);
  await page
    .locator('button[aria-expanded="false"][title$="the result sets of this slide"]')
    .first()
    .click();
  const list = page.getByTestId("result-sets");
  const edit = list.getByRole("button", { name: /^Edit / }).first();
  const original = ((await edit.getAttribute("aria-label")) ?? "").replace(/^Edit /, "");
  await edit.click();
  const dialog = page.getByRole("dialog", { name: `Edit ${original}` });
  await dialog.getByRole("textbox", { name: "Name" }).fill("Renamed detector");
  await dialog.getByRole("textbox", { name: "Note" }).fill("Retrained on round two");
  await dialog.getByRole("button", { name: "Save result set" }).click();
  await expect(page.getByRole("dialog", { name: `Edit ${original}` })).toHaveCount(0);
  await expect(list.getByText("Renamed detector").first()).toBeVisible();
  await expect(list.getByText("Retrained on round two").first()).toBeVisible();
});
