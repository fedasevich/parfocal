import { expect, type Page, test } from "./a11y.ts";
import { chooseFromFolderMenu } from "./row-menus.ts";

const p07 = "00000000-0000-4000-8003-000000000007";
const p03 = "00000000-0000-4000-8003-000000000003";
const storage = "http://127.0.0.1:9161/e2e";

type Created = { filename: string; folderId: string | null };

async function fakeStorage(page: Page) {
  const created: Created[] = [];
  let counter = 0;
  const headersOf = (origin: string | undefined) => ({
    "access-control-allow-origin": origin ?? "*",
    "access-control-allow-credentials": "true",
    "access-control-allow-headers": "*",
    "access-control-allow-methods": "GET, POST, PUT, DELETE, OPTIONS",
    "access-control-expose-headers": "ETag, Location",
  });
  await page.context().route(`${storage}/**`, async (route) => {
    const request = route.request();
    const headers = headersOf(request.headers().origin);
    const path = new URL(request.url()).pathname.replace("/e2e", "");
    if (request.method() === "OPTIONS") {
      await route.fulfill({ status: 204, headers });
    } else if (request.method() === "GET" && path === "/uploads/open") {
      await route.fulfill({ status: 200, headers, json: null });
    } else if (request.method() === "POST" && path === "/uploads/s3/multipart") {
      counter += 1;
      const draft = request.postDataJSON() as {
        filename: string;
        metadata: { folder_id?: string };
      };
      created.push({ filename: draft.filename, folderId: draft.metadata.folder_id ?? null });
      await route.fulfill({
        status: 201,
        headers,
        json: {
          key: `t/x/quarantine/${counter}/file`,
          uploadId: `up-${counter}`,
          part_size: 16777216,
          part_count: 1,
        },
      });
    } else if (request.method() === "GET" && /\/uploads\/s3\/multipart\/[^/]+\/\d+$/.test(path)) {
      await route.fulfill({
        status: 200,
        headers,
        json: { url: `${storage}/part/${path.split("/")[4]}`, expires: 900 },
      });
    } else if (request.method() === "GET" && path.startsWith("/uploads/s3/multipart/")) {
      await route.fulfill({ status: 200, headers, json: [] });
    } else if (request.method() === "PUT" && path.startsWith("/part/")) {
      await route.fulfill({ status: 200, headers: { ...headers, etag: '"abc"' }, body: "" });
    } else if (request.method() === "POST" && path.endsWith("/complete")) {
      await route.fulfill({
        status: 200,
        headers,
        json: { location: "/jobs/1", key: "k", uploadId: "u", job_id: "j", etag: "abc" },
      });
    } else {
      await route.fulfill({ status: 200, headers, json: {} });
    }
  });
  return created;
}

test.use({ actionTimeout: 20_000 });
expect.configure({ timeout: 20_000 });

const targets = [
  { name: "P07", project: p07, label: "S26-91001", owner: "DH" },
  { name: "P03", project: p03, label: "S26-91002", owner: "LM" },
] as const;

for (const target of targets) {
  test(`a folder is created in ${target.name} and a slide is uploaded into it`, async ({
    page,
  }) => {
    const created = await fakeStorage(page);
    const bodies: Record<string, unknown>[] = [];
    page.on("request", (request) => {
      if (
        request.method() === "POST" &&
        request.url().endsWith(`/api/projects/${target.project}/folders`)
      ) {
        bodies.push(request.postDataJSON() as Record<string, unknown>);
      }
    });

    await page.goto(`/projects/${target.project}?as=${target.owner}`);
    await page.getByRole("button", { name: "New folder" }).click();
    const dialog = page.getByRole("dialog", { name: "New folder" });
    await expect(dialog.getByRole("textbox")).toHaveCount(1);
    await dialog.getByLabel("Name").fill(target.label);
    const response = page.waitForResponse(
      (candidate) =>
        candidate.url().endsWith(`/api/projects/${target.project}/folders`) &&
        candidate.request().method() === "POST",
    );
    await dialog.getByRole("button", { name: "Create folder" }).click();
    const folderId = ((await (await response).json()) as { id: string }).id;
    await expect(dialog).toBeHidden();
    expect(bodies[0]).toEqual({ name: target.label });

    const group = page.getByTestId("folder-group").filter({ hasText: target.label });
    await expect(group).toBeVisible();
    await chooseFromFolderMenu(group, "Upload slides");
    await expect(page).toHaveURL(new RegExp(`/folders/${folderId}/upload`));
    await page.getByTestId("file-input").setInputFiles({
      name: "fake_slide.svs",
      mimeType: "application/octet-stream",
      buffer: Buffer.from("slide"),
    });
    await expect(page.getByTestId("upload-row")).toHaveAttribute("data-status", "done");
    expect(created).toEqual([{ filename: "fake_slide.svs", folderId }]);
  });
}
