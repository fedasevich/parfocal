import type { Page } from "@playwright/test";
import { expect, test } from "./a11y.ts";

const p07 = "00000000-0000-4000-8003-000000000007";
const a3 = "00000000-0000-4000-8005-000000000003";
const p03 = "00000000-0000-4000-8003-000000000003";

const settingsOf = async (page: Page, project: string, who: string, more = "") => {
  await page.goto(`/projects/${project}?tab=settings&as=${who}${more}`);
  const settings = page.getByTestId("project-settings");
  await expect(settings).toBeVisible({ timeout: 20_000 });
  return settings;
};

const roles = [
  { who: "SM", project: p07, role: "a project reviewer", owner: "Daniel Hruška" },
  { who: "JR", project: p03, role: "a project viewer", owner: "Lenka Malá" },
] as const;

for (const { who, project, role, owner } of roles) {
  test(`${role} reads the settings as text and is told who can change them`, async ({ page }) => {
    const settings = await settingsOf(page, project, who);
    await expect(settings.getByTestId("settings-read-only")).toContainText(
      `Only the project owners can change these settings: ${owner}`,
    );
    for (const control of ["textbox", "switch", "radio", "combobox"] as const)
      await expect(settings.getByRole(control)).toHaveCount(0);
    await expect(settings.getByRole("button", { name: /Delete|Save|Raise|Lower/ })).toHaveCount(0);
    for (const link of ["Add a class", "Edit the form", "Invite people"])
      await expect(settings.getByRole("link", { name: link })).toHaveCount(0);
    await expect(settings.getByRole("button", { name: "Manage" })).toHaveCount(0);
    await expect(settings.getByTestId("project-classes")).toBeVisible();
    await expect(settings.getByTestId("id-matching")).toContainText("0.5");
  });

  test(`${role} gets no start on the project page and no class dialog`, async ({ page }) => {
    await settingsOf(page, project, who, "&modal=addcls");
    await expect(page.getByRole("dialog", { name: "Add a class" })).toHaveCount(0);
    await expect(page.getByTestId("new-folder")).toHaveCount(0);
    await expect(
      page.getByTestId("project-page").getByRole("button", { name: "Upload" }),
    ).toHaveCount(0);
    await expect(page.getByText("Run a model")).toHaveCount(0);
  });
}

test("an owner changes the settings and sees no read-only line", async ({ page }) => {
  const settings = await settingsOf(page, p07, "DH");
  await expect(settings.getByTestId("settings-read-only")).toHaveCount(0);
  await expect(settings.getByRole("textbox", { name: "Project name" })).toBeVisible();
  await expect(settings.getByRole("link", { name: "Add a class" })).toBeVisible();
  await expect(page.getByTestId("new-folder")).toBeVisible();
  const saved = page.waitForResponse(
    (response) => response.request().method() === "PATCH" && response.url().includes(p07),
  );
  const name = settings.getByRole("textbox", { name: "Project name" });
  await name.fill("Renamed by its owner");
  await name.press("Tab");
  const answer = await saved;
  expect(answer.ok()).toBe(true);
});

const palette = async (page: Page, path: string) => {
  await page.goto(path);
  await expect(page.getByTestId("project-page")).toBeVisible({ timeout: 20_000 });
  await page.keyboard.press("ControlOrMeta+k");
  await page.getByRole("dialog").getByRole("combobox").fill("Run a model");
  await expect(page.getByRole("option").first()).toBeVisible();
  return page.getByRole("option", { name: /^Run a model/ });
};

test("the command palette offers Run a model to someone who may run one", async ({ page }) => {
  await expect(await palette(page, `/projects/${p07}?as=DH`)).toHaveCount(1);
});

test("the command palette offers no Run a model to a project reviewer", async ({ page }) => {
  await page.goto(`/projects/${p07}?as=SM`);
  await expect(page.getByTestId("project-page")).toBeVisible({ timeout: 20_000 });
  await page.keyboard.press("ControlOrMeta+k");
  await page.getByRole("dialog").getByRole("combobox").fill("Run a model");
  await expect(page.getByRole("option", { name: /^Run a model/ })).toHaveCount(0);
});

for (const [who, offered] of [
  ["DH", 1],
  ["SM", 0],
] as const) {
  test(`home and an open slide offer Run a model ${offered} times to ${who}`, async ({ page }) => {
    await page.goto(`/?as=${who}`);
    await expect(page.getByText("Start something", { exact: true })).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.locator("main").getByRole("button", { name: /^Run a model/ })).toHaveCount(
      offered,
    );
    await page.goto(`/projects/${p07}/slides/${a3}?tab=objects&as=${who}`);
    await expect(page.getByTestId("slide-stage")).toHaveAttribute("data-state", "ready", {
      timeout: 40_000,
    });
    await expect(page.getByText("Nothing measured yet.").first()).toBeVisible();
    await expect(page.getByTestId("start-run")).toHaveCount(offered);
  });
}

test("a run offers no retry or run again to someone who may not run models", async ({ page }) => {
  await page.goto("/ai-runs?as=JR");
  await expect(page.getByTestId("ai-run-row").first()).toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole("button", { name: /^Retry/ })).toHaveCount(0);
  await page.getByRole("button", { name: "More actions for Colon cell typer" }).click();
  await expect(page.getByRole("menuitem", { name: /Run again/ })).toHaveCount(0);
  await page.getByRole("menuitem", { name: "Open details" }).click();
  const drawer = page.getByTestId("ai-run-drawer");
  await expect(drawer).toBeVisible();
  await expect(drawer.getByRole("button", { name: /Retry|Run again/ })).toHaveCount(0);
});

for (const { who, role } of [
  { who: "SM", role: "a reviewer" },
  { who: "JR", role: "a viewer" },
]) {
  test(`${role} is offered no upload and no new task on Home, in the top bar and the palette`, async ({
    page,
  }) => {
    await page.goto(`/?as=${who}`);
    await expect(page.getByRole("button", { name: /^Find an object/ })).toBeVisible();
    for (const name of [/^Upload/, /^New review task/, /^Run a model/])
      await expect(page.getByRole("button", { name })).toHaveCount(0);
    await page.keyboard.press("ControlOrMeta+k");
    const search = page.getByRole("dialog").getByRole("combobox");
    for (const [words, entry] of [
      ["Upload slides", /^Upload slides and results/],
      ["New review task", /^New review task/],
    ] as const) {
      await search.fill(words);
      await expect(search).toHaveValue(words);
      await expect(page.getByRole("option", { name: entry })).toHaveCount(0);
    }
  });
}

test("a researcher is offered upload and a new task on Home and in the top bar", async ({
  page,
}) => {
  await page.goto("/?as=DH");
  await expect(page.getByRole("button", { name: /^Upload/ })).toHaveCount(2);
  await expect(page.getByRole("button", { name: /^New review task/ })).toBeVisible();
});

test("only a project owner is offered sign off and disagreements on a task", async ({ page }) => {
  const disagreements = page.getByRole("menuitem", { name: "Disagreements" });
  const openMenuAs = async (who: string) => {
    await page.goto(`/projects/${p07}?tab=tasks&as=${who}`);
    const more = page.getByTestId("task-row-menu").first();
    await expect(more).toBeVisible({ timeout: 20_000 });
    await more.click();
    await expect(page.getByRole("menuitem", { name: "Details" })).toBeVisible();
  };
  await openMenuAs("DH");
  await expect(disagreements).toBeVisible();
  await page.keyboard.press("Escape");
  await openMenuAs("SM");
  await expect(disagreements).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Sign off", exact: true })).toHaveCount(0);
});
