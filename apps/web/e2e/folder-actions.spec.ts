import { expect as baseExpect, test as baseTest } from "@playwright/test";
import { expect, test } from "./a11y.ts";
import { area, ok, onRealApi, realTags, signIn } from "./real.ts";

const p07 = "00000000-0000-4000-8003-000000000007";

test("an owner renames and deletes a folder on the project page and handles clashes and refusals", async ({
  page,
}) => {
  await page.goto(`/projects/${p07}?tab=slides&as=DH`);

  await page.getByRole("button", { name: "More actions for folder S26-04812" }).click();
  await page.getByRole("menuitem", { name: "Rename" }).click();
  const lockedRename = page.getByRole("dialog", { name: "Rename folder" });
  await lockedRename.getByLabel("Name").fill("Blocked rename");
  await lockedRename.getByRole("button", { name: "Rename folder" }).click();
  await expect(lockedRename.getByRole("alert")).toContainText("signed-off");
  await lockedRename.getByRole("button", { name: "Cancel" }).click();

  await page.getByRole("button", { name: "More actions for folder S26-04812" }).click();
  await page.getByRole("menuitem", { name: "Delete" }).click();
  const lockedDelete = page.getByRole("dialog", { name: "Delete folder S26-04812?" });
  await expect(lockedDelete).toContainText(
    "3 slides move directly into the project. No slides are deleted.",
  );
  await lockedDelete.getByRole("button", { name: "Delete folder" }).click();
  await expect(lockedDelete.getByRole("alert")).toContainText("signed-off");
  await lockedDelete.getByRole("button", { name: "Cancel" }).click();

  await page.getByRole("button", { name: "More actions for folder S26-04751" }).click();
  await page.getByRole("menuitem", { name: "Rename" }).click();
  const renameDialog = page.getByRole("dialog", { name: "Rename folder" });
  await renameDialog.getByLabel("Name").fill("S26-04812");
  await renameDialog.getByRole("button", { name: "Rename folder" }).click();
  await expect(renameDialog.getByRole("alert")).toContainText("already used");
  await renameDialog.getByLabel("Name").fill("Batch 9");
  await renameDialog.getByRole("button", { name: "Rename folder" }).click();
  await expect(renameDialog).toBeHidden();
  await expect(page.getByText("Folder Batch 9")).toBeVisible();
  await expect(page.getByText("Folder S26-04751")).toHaveCount(0);

  await page.getByRole("button", { name: "More actions for folder Batch 9" }).click();
  await page.getByRole("menuitem", { name: "Delete" }).click();
  const deleteOne = page.getByRole("dialog", { name: "Delete folder Batch 9?" });
  await expect(deleteOne).toContainText(
    "1 slide moves directly into the project. No slides are deleted.",
  );
  await deleteOne.getByRole("button", { name: "Delete folder" }).click();
  await expect(deleteOne).toBeHidden();
  await expect(page.getByText("Folder Batch 9")).toHaveCount(0);
  await expect(page.getByTestId("slide-row").filter({ hasText: "S26-04751_A1" })).toBeVisible();

  await page.getByRole("button", { name: "More actions for folder S26-04740" }).click();
  await page.getByRole("menuitem", { name: "Delete" }).click();
  const deleteClash = page.getByRole("dialog", { name: "Delete folder S26-04740?" });
  await deleteClash.getByRole("button", { name: "Delete folder" }).click();
  await expect(deleteClash).toBeHidden();
  await expect(page.getByTestId("slide-row").filter({ hasText: "A1 (2) · H&E" })).toBeVisible();
  await expect(page.getByTestId("slide-row").filter({ hasText: "S26-04751_A1" })).toBeVisible();
});

test("an owner edits the label and stain of a slide outside a folder", async ({ page }) => {
  const sent: { method: string; url: string; body: unknown }[] = [];
  page.on("request", (request) => {
    if (request.method() === "PATCH" && /\/api\/slides\/[^/]+$/.test(request.url())) {
      sent.push({ method: request.method(), url: request.url(), body: request.postDataJSON() });
    }
  });

  await page.goto(`/projects/${p07}?tab=slides&as=DH`);
  const looseRow = page.getByTestId("slide-row").filter({ hasText: "tumor_031" });
  await looseRow.getByRole("button", { name: "Edit" }).click();
  const dialog = page.getByRole("dialog", { name: "Edit slide" });
  await expect(dialog.getByLabel("Label")).toHaveValue("tumor_031");
  await expect(dialog.getByLabel("Stain")).toHaveValue("H&E");

  await dialog.getByLabel("Label").fill("tumor_044");
  await dialog.getByRole("button", { name: "Save slide" }).click();
  await expect(dialog).toContainText("Another slide is already labelled tumor_044.");
  expect(sent).toEqual([]);

  await dialog.getByLabel("Label").fill("tumor_031-b");
  await dialog.getByLabel("Stain").fill("PAS");
  await dialog.getByRole("button", { name: "Save slide" }).click();
  await expect(dialog).toBeHidden();
  expect(sent.map(({ method, body }) => ({ method, body }))).toEqual([
    { method: "PATCH", body: { label: "tumor_031-b", stain: "PAS" } },
  ]);

  const updated = page.getByTestId("slide-row").filter({ hasText: "tumor_031-b · PAS" });
  await expect(updated).toBeVisible();
  await updated.getByRole("button", { name: "Edit" }).click();
  const again = page.getByRole("dialog", { name: "Edit slide" });
  await expect(again.getByLabel("Label")).toHaveValue("tumor_031-b");
  await expect(again.getByLabel("Stain")).toHaveValue("PAS");
});

test("a project reviewer gets no folder menu or loose slide editing", async ({ page }) => {
  await page.goto(`/projects/${p07}?tab=slides&as=LM`);
  await expect(page.getByText("Folder S26-04812")).toBeVisible();
  await expect(page.getByTestId("folder-row-menu")).toHaveCount(0);
  const looseRow = page.getByTestId("slide-row").filter({ hasText: "tumor_031" });
  await expect(looseRow).toBeVisible();
  await expect(looseRow.getByRole("button", { name: "Edit" })).toHaveCount(0);
});

baseTest(
  "an owner renames a folder, deletes it to move its slide into the project, and edits that loose slide",
  realTags(area.project),
  async ({ page }) => {
    await signIn(page, "/my-work");
    const stamp = Date.now();
    let projectId = p07;
    let initialFolder = "S26-04751";
    let cleanupName: string | null = null;
    let movedSlideTitle = "A1 · H&E";

    if (onRealApi) {
      cleanupName = `Folder actions ${stamp}`;
      const created = await ok<{ id: string }>(page, "POST", "/api/projects", {
        name: cleanupName,
        template: "none",
      });
      projectId = created.id;
      const sample = await ok<{ id: string }>(page, "POST", "/api/projects/sample");
      const sampleSlides = await ok<{ id: string }[]>(
        page,
        "GET",
        `/api/projects/${sample.id}/slides`,
      );
      baseExpect(sampleSlides.length).toBeGreaterThan(0);
      const copied = await ok<{ copies: { slide_id: string }[] }>(
        page,
        "POST",
        `/api/projects/${projectId}/slide-copies`,
        { slide_ids: [sampleSlides[0]?.id] },
      );
      const slideId = copied.copies[0]?.slide_id;
      baseExpect(slideId).toBeTruthy();
      initialFolder = `Batch-${stamp}`;
      const folder = await ok<{ id: string }>(page, "POST", `/api/projects/${projectId}/folders`, {
        name: initialFolder,
      });
      await ok(page, "POST", `/api/slides/${slideId}/move`, {
        folder_id: folder.id,
        reason: "Placing copied slide into the test folder",
      });
      const detail = await ok<{ slides: { label: string; stain: string }[] }>(
        page,
        "GET",
        `/api/projects/${projectId}/folders/${folder.id}`,
      );
      const first = detail.slides[0];
      baseExpect(first).toBeTruthy();
      movedSlideTitle = `${first?.label} · ${first?.stain}`;
    }

    try {
      const targetUrl = onRealApi
        ? `/projects/${projectId}?tab=slides`
        : `/projects/${projectId}?tab=slides&as=DH`;
      await page.goto(targetUrl);
      const renamedFolder = `Renamed-${stamp}`;
      await page.getByRole("button", { name: `More actions for folder ${initialFolder}` }).click();
      await page.getByRole("menuitem", { name: "Rename" }).click();
      const renameDialog = page.getByRole("dialog", { name: "Rename folder" });
      await renameDialog.getByLabel("Name").fill(renamedFolder);
      await renameDialog.getByRole("button", { name: "Rename folder" }).click();
      await baseExpect(renameDialog).toBeHidden();
      await baseExpect(page.getByText(`Folder ${renamedFolder}`)).toBeVisible();

      await page.getByRole("button", { name: `More actions for folder ${renamedFolder}` }).click();
      await page.getByRole("menuitem", { name: "Delete" }).click();
      const deleteDialog = page.getByRole("dialog", { name: `Delete folder ${renamedFolder}?` });
      await baseExpect(deleteDialog).toContainText(
        "1 slide moves directly into the project. No slides are deleted.",
      );
      await deleteDialog.getByRole("button", { name: "Delete folder" }).click();
      await baseExpect(deleteDialog).toBeHidden();
      await baseExpect(page.getByText(`Folder ${renamedFolder}`)).toHaveCount(0);

      const looseRow = page
        .getByTestId("slide-row")
        .filter({
          hasText: movedSlideTitle,
          has: page.getByRole("button", { name: "Edit" }),
        })
        .first();
      await baseExpect(looseRow).toBeVisible();
      await looseRow.getByRole("button", { name: "Edit" }).click();
      const editDialog = page.getByRole("dialog", { name: "Edit slide" });
      const nextLabel = `Loose-${stamp}`;
      await editDialog.getByLabel("Label").fill(nextLabel);
      await editDialog.getByLabel("Stain").fill("PAS");
      await editDialog.getByRole("button", { name: "Save slide" }).click();
      await baseExpect(editDialog).toBeHidden();
      await baseExpect(
        page.getByTestId("slide-row").filter({ hasText: `${nextLabel} · PAS` }),
      ).toBeVisible();

      if (onRealApi) {
        await page.reload();
        await baseExpect(page.getByText(`Folder ${renamedFolder}`)).toHaveCount(0);
        await baseExpect(
          page.getByTestId("slide-row").filter({ hasText: `${nextLabel} · PAS` }),
        ).toBeVisible();
      }
    } finally {
      if (cleanupName !== null) {
        await ok(page, "DELETE", `/api/projects/${projectId}`, { name: cleanupName });
      }
    }
  },
);
