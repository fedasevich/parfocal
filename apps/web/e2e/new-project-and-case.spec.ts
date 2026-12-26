import type { Page } from "./a11y.ts";
import { signInAs } from "./persona.ts";
import { expect, test } from "./telemetry-capture.ts";

const p07 = "00000000-0000-4000-8003-000000000007";
const created = "00000000-0000-4000-8003-000000000012";

const networkNoise = /^(Failed to load resource|\[MSW\]|ZodError)/;

function watchErrors(page: Page) {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error" && !networkNoise.test(message.text())) {
      errors.push(message.text().split("\n")[0] ?? "");
    }
  });
  return errors;
}

test("a project and a folder are created through the fake API", async ({ page }) => {
  const errors = watchErrors(page);
  const bodies: Record<string, unknown>[] = [];
  page.on("request", (request) => {
    if (request.method() === "POST" && /\/api\/projects(\/[^/]+\/folders)?$/.test(request.url())) {
      bodies.push(request.postDataJSON() as Record<string, unknown>);
    }
  });

  await page.goto("/projects/new");
  const drawer = page.getByRole("dialog", { name: "New project" });
  await expect(drawer).toContainText("Gets its number when created");
  await drawer.getByRole("button", { name: "Create and upload" }).click();
  await expect(drawer).toContainText("Give the project a name.");

  await expect(drawer.getByRole("radiogroup", { name: "Privacy" })).toHaveCount(0);
  await drawer.getByRole("textbox").fill("Fake study, model B");
  await drawer.getByRole("radio", { name: /^Cell review/ }).click();
  await expect(drawer.getByRole("radio", { name: /^PanNuke/ })).toBeChecked();
  await drawer.getByRole("button", { name: "Create and upload" }).click();

  await expect(page).toHaveURL(new RegExp(`/projects/${created}/upload`));
  await expect(page.getByText("Into Fake study, model B")).toBeVisible();
  expect(bodies[0]).toEqual({
    name: "Fake study, model B",
    template: "cell-review",
    taxonomy: "pannuke",
  });

  await page.getByRole("link", { name: "Fake study, model B" }).click();
  await expect(page.getByRole("heading", { name: "Fake study, model B" })).toBeVisible();
  await expect(page.getByTestId("project-page")).not.toContainText("Clinical");
  await expect(page.getByTestId("project-page")).not.toContainText("De-identified");

  await page.getByRole("button", { name: "New folder" }).click();
  const folderDialog = page.getByRole("dialog", { name: "New folder" });
  await expect(folderDialog.getByRole("textbox")).toHaveCount(1);
  await folderDialog.getByLabel("Name").fill("S26-90001");
  await folderDialog.getByRole("button", { name: "Create folder" }).click();

  await expect(folderDialog).toBeHidden();
  await expect(page.getByTestId("project-page")).toContainText("1 folder");
  expect(bodies[1]).toEqual({ name: "S26-90001" });
  expect(errors).toEqual([]);
});

test("a folder in an existing project is created", async ({ page }) => {
  await signInAs(page, "DH");
  const errors = watchErrors(page);
  const bodies: Record<string, unknown>[] = [];
  page.on("request", (request) => {
    if (request.method() === "POST" && request.url().endsWith(`/api/projects/${p07}/folders`)) {
      bodies.push(request.postDataJSON() as Record<string, unknown>);
    }
  });

  await page.goto(`/projects/${p07}`);
  await page.getByRole("button", { name: "New folder" }).click();
  const dialog = page.getByRole("dialog", { name: "New folder" });
  await dialog.getByRole("button", { name: "Create folder" }).click();
  await expect(dialog).toContainText("Give the folder a name.");

  await dialog.getByLabel("Name").fill("S26-04812");
  await dialog.getByRole("button", { name: "Create folder" }).click();
  await expect(dialog.getByRole("alert")).toContainText("This folder name is already used");

  await dialog.getByLabel("Name").fill("S26-90002");
  await dialog.getByRole("button", { name: "Create folder" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByTestId("folder-group").filter({ hasText: "S26-90002" })).toBeVisible();
  expect(bodies.at(-1)).toEqual({ name: "S26-90002" });
  expect(errors).toEqual([]);
});
