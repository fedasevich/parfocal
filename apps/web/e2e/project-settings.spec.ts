import { expect, test } from "./a11y.ts";
import { signInAs } from "./persona.ts";

const p07 = "00000000-0000-4000-8003-000000000007";

test("review defaults, study template and ID matching save on the project", async ({ page }) => {
  await page.goto(`/projects/${p07}?tab=settings&as=DH`);
  const settings = page.getByTestId("project-settings");
  await expect(settings.getByRole("region", { name: "Privacy" })).toHaveCount(0);
  await expect(settings.getByRole("region", { name: "Lab models" })).toHaveCount(0);
  const changes: Record<string, unknown>[] = [];
  page.on("request", (request) => {
    if (request.method() === "PATCH")
      changes.push(request.postDataJSON() as Record<string, unknown>);
  });
  const blind = settings.getByRole("switch", { name: "Blind review" });
  await expect(blind).toBeChecked();
  await blind.click();
  await expect(blind).not.toBeChecked();
  const firstRead = settings.getByRole("switch", { name: "Hide the AI for a first read" });
  await firstRead.click();
  await expect(firstRead).toBeChecked();
  const templates = settings.getByRole("radiogroup", { name: "Study template" }).getByRole("radio");
  await templates.last().click();
  await expect(templates.last()).toBeChecked();
  await settings.getByRole("button", { name: "Raise Region overlap" }).click();
  await expect(settings.getByRole("textbox", { name: "Region overlap" })).toHaveValue("0.55");
  await settings.getByRole("button", { name: "Lower Cell distance" }).click();
  await expect(settings.getByRole("textbox", { name: "Cell distance" })).toHaveValue("3.5");
  await expect
    .poll(() => changes.map((change) => Object.keys(change)[0]))
    .toEqual([
      "blinded",
      "ai_hidden_first_read",
      "study_template_id",
      "match_iou",
      "match_distance_um",
    ]);
});

test("an owner renames the project, Escape keeps the old name", async ({ page }) => {
  await page.goto(`/projects/${p07}?tab=settings&as=DH`);
  const name = page.getByTestId("project-settings").getByRole("textbox", { name: "Project name" });
  const before = await name.inputValue();
  const changes: Record<string, unknown>[] = [];
  page.on("request", (request) => {
    if (request.method() === "PATCH")
      changes.push(request.postDataJSON() as Record<string, unknown>);
  });
  await name.fill("Draft that is thrown away");
  await name.press("Escape");
  await expect(name).toHaveValue(before);
  await name.fill("  Lymph node study  ");
  await name.press("Enter");
  await expect(page.getByText("Project renamed.")).toBeVisible();
  await expect(name).toHaveValue("Lymph node study");
  expect(changes).toEqual([{ name: "Lymph node study" }]);
});

test("an access request link opens a prefilled confirm that adds the person", async ({ page }) => {
  await signInAs(page, "DH");
  const asker = "00000000-0000-4000-8001-000000000005";
  await page.goto(`/projects/${p07}?tab=people&add=${asker}`);
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText("Add Tomáš Beneš to P07?")).toBeVisible();
  await dialog.getByRole("button", { name: "Add as reviewer" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByTestId("project-settings").getByText("Tomáš Beneš")).toBeVisible();
});

test("an owner deletes a project only after typing its name", async ({ page }) => {
  await signInAs(page, "DH");
  const deletions: Record<string, unknown>[] = [];
  page.on("request", (request) => {
    if (request.method() === "DELETE" && request.url().endsWith(`/api/projects/${p07}`))
      deletions.push(request.postDataJSON() as Record<string, unknown>);
  });
  await page.goto(`/projects/${p07}?tab=settings&as=SM`);
  const settings = page.getByTestId("project-settings");
  await expect(settings.getByTestId("settings-read-only")).toContainText("Daniel Hruška");
  await expect(settings.getByRole("switch", { name: "Blind review" })).toHaveCount(0);
  await expect(settings.getByRole("button", { name: "Delete project" })).toHaveCount(0);

  await page.goto(`/projects/${p07}?tab=settings&as=DH`);
  await settings.getByRole("button", { name: "Delete project" }).click();
  const dialog = page.getByRole("dialog", { name: "Delete P07?" });
  await expect(dialog.getByTestId("project-delete-goes")).toContainText("61 slides");
  await expect(dialog).toContainText("an owner can restore the project");
  await dialog.getByRole("button", { name: "Delete project" }).click();
  await expect(dialog).toContainText("Type Sentinel node AI evaluation to confirm.");
  await dialog.getByRole("textbox").fill("Sentinel node");
  await expect(dialog.getByRole("button", { name: "Delete project" })).toBeDisabled();
  await expect(dialog).toContainText("The name does not match.");
  expect(deletions).toHaveLength(0);
  await dialog.getByRole("textbox").fill("Sentinel node AI evaluation");
  await dialog.getByRole("button", { name: "Delete project" }).click();
  await expect(dialog).toHaveCount(0);
  expect(deletions).toEqual([{ name: "Sentinel node AI evaluation" }]);
  await expect(page).not.toHaveURL(/\/projects\//);
});

test("an owner finds a deleted project in Deleted projects and restores it", async ({ page }) => {
  const restores: string[] = [];
  page.on("request", (request) => {
    if (request.method() === "POST" && request.url().endsWith(`/api/projects/${p07}/undelete`))
      restores.push(request.url());
  });
  await page.goto(`/projects/${p07}?tab=settings&as=DH`);
  await page
    .getByTestId("project-settings")
    .getByRole("button", { name: "Delete project" })
    .click();
  const dialog = page.getByRole("dialog", { name: "Delete P07?" });
  await dialog.getByRole("textbox").fill("Sentinel node AI evaluation");
  await dialog.getByRole("button", { name: "Delete project" }).click();
  await expect(dialog).toHaveCount(0);

  await page.evaluate(() => {
    window.history.pushState({}, "", "/admin?section=projects");
    window.dispatchEvent(new PopStateEvent("popstate"));
  });
  const deleted = page.getByTestId("deleted-projects");
  await expect(deleted).toContainText("Sentinel node AI evaluation");
  await deleted.getByRole("button", { name: "Restore Sentinel node AI evaluation" }).click();
  await expect(page.getByTestId("deleted-projects-empty")).toBeVisible();
  expect(restores).toHaveLength(1);
  await expect(page.getByRole("cell", { name: "Sentinel node AI evaluation P07" })).toBeVisible();

  const projectRow = page.getByRole("row", { name: /Sentinel node AI evaluation/ });
  await page.getByRole("button", { name: "Archive Sentinel node AI evaluation" }).click();
  await expect(projectRow).toHaveCount(0);
  await page.getByRole("radio", { name: "Archived" }).click();
  await expect(projectRow).toContainText("Archived");
  await page.getByRole("button", { name: "Unarchive Sentinel node AI evaluation" }).click();
  await expect(projectRow).toHaveCount(0);
  await page.getByRole("radio", { name: "Active" }).click();
  await expect(projectRow).toContainText("Active");

  await page.getByRole("link", { name: "Back to Parfocal" }).click();
  await expect(page.getByText("Sentinel node AI evaluation").first()).toBeVisible();
});

test("the last arrival reads as a day and a time", async ({ page }) => {
  await page.goto(`/projects/${p07}?tab=settings&as=DH`);
  await expect(page.getByTestId("project-settings")).toContainText(/Last arrival 12 Oct \d\d:42,/);
});
