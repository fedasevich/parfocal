import { expect, test } from "./a11y.ts";
import { chooseFromFirstFolderMenu } from "./row-menus.ts";

const p07 = "00000000-0000-4000-8003-000000000007";

test("an owner edits label, stain and order of the slides of a folder through the fake API", async ({
  page,
}) => {
  const sent: { method: string; url: string; body: unknown }[] = [];
  page.on("request", (request) => {
    if (
      /\/api\/(slides\/[^/]+|projects\/[^/]+\/folders\/[^/]+\/slide-order)$/.test(request.url())
    ) {
      sent.push({ method: request.method(), url: request.url(), body: request.postDataJSON() });
    }
  });

  await page.goto(`/projects/${p07}?tab=slides&as=DH`);
  await chooseFromFirstFolderMenu(page, "Edit slides");
  const dialog = page.getByRole("dialog", { name: "Edit slides" });
  await expect(dialog.getByTestId("slide-edit-row")).toHaveCount(3);
  await expect(dialog.getByLabel("Label of slide 1")).toHaveValue("A1");
  await expect(dialog.getByLabel(/^Block of slide/)).toHaveCount(0);
  await expect(dialog.getByLabel(/^Level of slide/)).toHaveCount(0);
  await expect(dialog.getByLabel("Requested by")).toHaveCount(0);
  await expect(dialog.getByTestId("slide-edit-row").first().getByRole("textbox")).toHaveCount(2);

  await dialog.getByLabel("Stain of slide 1").fill("PAS");
  await dialog.getByRole("button", { name: "Move A3 up" }).click();
  await expect(dialog.getByLabel("Label of slide 2")).toHaveValue("A3");

  await dialog.getByLabel("Label of slide 1").fill("A2");
  await dialog.getByRole("button", { name: "Save slides" }).click();
  await expect(dialog).toContainText("Another slide is already labelled A2.");
  expect(sent).toEqual([]);

  await dialog.getByLabel("Label of slide 1").fill("A1-b");
  await dialog.getByRole("button", { name: "Save slides" }).click();
  await expect(dialog).toBeHidden();
  expect(sent.map(({ method, body }) => ({ method, body }))).toEqual([
    { method: "PATCH", body: { label: "A1-b", stain: "PAS" } },
    {
      method: "PUT",
      body: { slide_ids: [expect.any(String), expect.any(String), expect.any(String)] },
    },
  ]);

  await chooseFromFirstFolderMenu(page, "Edit slides");
  const again = page.getByRole("dialog", { name: "Edit slides" });
  await expect(again.getByLabel("Label of slide 1")).toHaveValue("A1-b");
  await expect(again.getByLabel("Stain of slide 1")).toHaveValue("PAS");
  await expect(again.getByLabel("Label of slide 2")).toHaveValue("A3");
});

test("a project reviewer gets no slide editing", async ({ page }) => {
  await page.goto(`/projects/${p07}?tab=slides&as=LM`);
  await expect(page.getByText("Folder S26-04812")).toBeVisible();
  await expect(page.getByRole("button", { name: "Edit slides" })).toHaveCount(0);
});
