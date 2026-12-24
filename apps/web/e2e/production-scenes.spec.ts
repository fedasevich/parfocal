import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { build, type PreviewServer, preview } from "vite";
import { expect, type Page, test } from "./a11y.ts";

const firstPort = Number(process.env["PARFOCAL_E2E_PORT"] ?? 5183) + 2;
let origin = "";

let outDir = "";
let server: PreviewServer | undefined;

const deployedBuildEnv: Record<string, string | undefined> = {
  PARFOCAL_PUBLIC_APP_ENV: "prod",
  PARFOCAL_PUBLIC_FAKE_API: undefined,
  PARFOCAL_PUBLIC_DEV_TOOLS: undefined,
};
const runnerEnv = Object.fromEntries(
  Object.keys(deployedBuildEnv).map((key) => [key, process.env[key]]),
);

function useEnv(values: Record<string, string | undefined>) {
  for (const [key, value] of Object.entries(values)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
}

const developerPages = [
  "/prototype",
  "/flow-map",
  "/flow-map/walkthrough",
  "/spikes/hotkeys",
  "/spikes/input-traces",
  "/spikes/worklist",
  "/issue-states",
  "/issue-pages/not-found",
];

test.beforeAll(async () => {
  test.setTimeout(240_000);
  outDir = mkdtempSync(join(tmpdir(), "parfocal-production-scenes-"));
  useEnv(deployedBuildEnv);
  await build({ logLevel: "silent", build: { outDir, emptyOutDir: true } });
  server = await preview({
    logLevel: "silent",
    build: { outDir },
    preview: { port: firstPort, strictPort: false, host: "127.0.0.1" },
  });
  const address = server.httpServer.address();
  if (address === null || typeof address === "string") throw new Error("The preview has no port");
  origin = `http://127.0.0.1:${address.port}`;
});

test.afterAll(async () => {
  useEnv(runnerEnv);
  await server?.close();
  if (outDir !== "") rmSync(outDir, { recursive: true, force: true });
});

test("the deployed build shows the real sign-in for a prototype scene", async ({ page }) => {
  await page.route(`${origin}/api/**`, (route) =>
    new URL(route.request().url()).pathname === "/api/auth/password-sign-in"
      ? route.fulfill({ json: { available: true } })
      : route.fulfill({ status: 401, json: { detail: "Not signed in" } }),
  );
  await page.goto(`${origin}/sign-in?scene=noaccess`);
  await expect(page.getByRole("heading", { name: "Sign in to Parfocal" })).toBeVisible();
  await expect(page.getByRole("textbox", { name: "Work email" })).toBeVisible();
  await expect(page.getByTestId("issue-no-access")).toHaveCount(0);
});

const signedIn = {
  user_id: "u-1",
  display_name: "Test Person",
  initials: "TP",
  avatar_colour: 0,
  title: null,
  email: "test@parfocal.test",
  specialties: [],
  active_tenant_id: null,
  workspaces: [],
};

test("the deployed build opens the live upload for an upload scene", async ({ page }) => {
  await page.route(`${origin}/api/**`, (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/me") return route.fulfill({ json: signedIn });
    if (path === "/api/projects/p-1") return new Promise<void>(() => undefined);
    return route.fulfill({ status: 404, json: { detail: "Not here" } });
  });
  await page.goto(`${origin}/projects/p-1/upload?scene=allgood`);
  await expect(page.getByRole("status").filter({ hasText: "Loading the upload" })).toBeVisible();
  await expect(page.getByText("Mock only")).toHaveCount(0);
  await expect(page.getByText("Jump to the end")).toHaveCount(0);
});

test("the deployed build reaches none of the mock routes", async ({ page }) => {
  await page.route(`${origin}/api/**`, (route) =>
    new URL(route.request().url()).pathname === "/api/me"
      ? route.fulfill({ json: signedIn })
      : route.fulfill({ status: 404, json: { detail: "Not here" } }),
  );
  for (const path of developerPages) {
    await page.goto(`${origin}${path}`);
    await expect(page.getByTestId("issue-not-found"), path).toBeVisible();
  }
});

const setupBackend = async (page: Page, options: { workspaces: number; sample: number }) => {
  const calls: string[] = [];
  let workspaces = options.workspaces;
  const workspace = {
    tenant_id: "t-1",
    role: "reviewer",
    admin_rights: false,
    slug: "lab",
    name: "Lab",
    kind: "research",
    status: "active",
    organisation_name: "Lab",
    logo: "L",
    logo_colour: "#2f6fdf",
  };
  await page.route(`${origin}/api/**`, (route) => {
    const path = new URL(route.request().url()).pathname;
    const method = route.request().method();
    if (method !== "GET" && path.startsWith("/api/") && !path.includes("telemetry")) {
      calls.push(`${method} ${path}`);
    }
    if (path === "/api/me") {
      return route.fulfill({
        json: { ...signedIn, workspaces: Array.from({ length: workspaces }, () => workspace) },
      });
    }
    if (path === "/api/me/workspaces" && method === "POST") {
      workspaces = 1;
      return route.fulfill({
        status: 201,
        json: { ...workspace, ...(route.request().postDataJSON() as { name: string }) },
      });
    }
    if (path === "/api/me/setting-layers" && method === "PUT") {
      return workspaces === 0
        ? route.fulfill({ status: 403, json: { title: "No workspace", status: 403 } })
        : route.fulfill({ json: { lab: { values: {}, locked: [] }, personal: {} } });
    }
    if (path === "/api/projects/sample") {
      return route.fulfill({ status: options.sample, json: { id: "p-sample" } });
    }
    return route.fulfill({ status: 404, json: { detail: "Not here" } });
  });
  return calls;
};

test("setup without a workspace creates one before it opens the sample", async ({ page }) => {
  const calls = await setupBackend(page, { workspaces: 0, sample: 201 });
  await page.goto(`${origin}/setup?step=project`);
  await expect(page.getByText("setup creates “Test Person's workspace” for you")).toBeVisible();
  await page.goto(`${origin}/setup?step=done`);
  await expect(page.getByText("Create Test Person's workspace")).toBeVisible();
  await page.getByRole("button", { name: "Open the sample project", exact: true }).click();
  await expect(page).toHaveURL(/\/projects\/p-sample/);
  expect(calls.indexOf("POST /api/me/workspaces")).toBeGreaterThanOrEqual(0);
  expect(calls.indexOf("POST /api/me/workspaces")).toBeLessThan(
    calls.indexOf("POST /api/projects/sample"),
  );
});

test("setup without a workspace goes home when you wait for an invite", async ({ page }) => {
  const calls = await setupBackend(page, { workspaces: 0, sample: 201 });
  await page.goto(`${origin}/setup?step=project`);
  await page.getByRole("radio", { name: /Wait for an invite/ }).click();
  await expect(page.getByText("You are not in a workspace yet")).toHaveCount(0);
  await page.getByRole("button", { name: "Next: Viewer" }).click();
  await page.getByRole("button", { name: "Next: Done" }).click();
  await page.getByRole("button", { name: "Go to my home" }).click();
  await expect(page).toHaveURL(`${origin}/`);
  expect(calls).not.toContain("POST /api/me/workspaces");
});

test("setup opens a sample the workspace already has", async ({ page }) => {
  await setupBackend(page, { workspaces: 1, sample: 200 });
  await page.goto(`${origin}/setup?step=done`);
  await page.getByRole("button", { name: "Open the sample project", exact: true }).click();
  await expect(page).toHaveURL(/\/projects\/p-sample/);
});

test("setup sends a reviewer who may not open the sample to the home", async ({ page }) => {
  await setupBackend(page, { workspaces: 1, sample: 403 });
  await page.goto(`${origin}/setup?step=done`);
  await page.getByRole("button", { name: "Open the sample project", exact: true }).click();
  await expect(page.getByText("Only researchers can open the sample project")).toBeVisible();
  await page.getByRole("button", { name: "Go to my home" }).click();
  await expect(page).toHaveURL(`${origin}/`);
});

test("the fake API build still runs the same scene", async ({ page }) => {
  await page.goto("/sign-in?scene=noaccess");
  await expect(page.getByTestId("issue-no-access")).toBeVisible();
});
