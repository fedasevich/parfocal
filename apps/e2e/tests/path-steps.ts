import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { basename } from "node:path";
import { fixturePath } from "@parfocal/test-fixtures";
import type { Browser, BrowserContext, Page } from "@playwright/test";
import { expect, type Researcher, slowed } from "./harness.ts";
import { call, field, idOf, type Reply, root, signIn, sql, zitadelAdmin } from "./support.ts";

export const SLIDE = "CMU-1-Small-Region.svs";
const CELLS = `${root}packages/test-fixtures/model-results/cmu-1-small-region-svs/cells.geojson`;
const organisation = process.env["ZITADEL_ORGANIZATION_ID"] ?? "";
const run = process.env["PARFOCAL_E2E_RUN"] ?? "";

export async function uploadStatus(page: Page, uploadId: string): Promise<Reply> {
  let latest: Reply = { status: 0, json: null };
  await expect
    .poll(
      async () => {
        latest = await call(page, "GET", `/api/uploads/${uploadId}/status`);
        if (Reflect.get(latest.json ?? {}, "reason") === "needs-choices")
          await call(page, "PUT", `/api/uploads/${uploadId}/import-choices`, {});
        return String(Reflect.get(latest.json ?? {}, "status"));
      },
      { timeout: 180_000, intervals: [500, 1_000] },
    )
    .toMatch(/^(ready|failed|skipped)$/);
  expect(latest.json, JSON.stringify(latest.json)).toMatchObject({ status: "ready" });
  return latest;
}

export const uploadCells = (page: Page, projectId: string, slideId: string) =>
  uploadResult(page, projectId, slideId, "cells.geojson", readFileSync(CELLS));

export async function uploadResult(
  page: Page,
  projectId: string,
  slideId: string,
  filename: string,
  bytes: Buffer,
): Promise<string> {
  const created = await call(page, "POST", "/api/uploads/s3/multipart", {
    filename,
    type: "application/geo+json",
    metadata: { project_id: projectId, size: bytes.length, kind: "result", slide_id: slideId },
  });
  expect(created.status, JSON.stringify(created.json)).toBe(201);
  const uploadId = field(created, "uploadId");
  const key = encodeURIComponent(field(created, "key"));
  const base = `/api/uploads/s3/multipart/${uploadId}`;
  const signed = await call(page, "GET", `${base}/1?key=${key}`);
  expect(signed.status, JSON.stringify(signed.json)).toBe(200);
  const stored = await page.request.put(field(signed, "url"), { data: bytes });
  expect(stored.status()).toBe(200);
  const etag = (stored.headers()["etag"] ?? "").replaceAll('"', "");
  const done = await call(page, "POST", `${base}/complete?key=${key}`, {
    parts: [{ PartNumber: 1, ETag: etag }],
  });
  expect(done.status, JSON.stringify(done.json)).toBe(200);
  return field(await uploadStatus(page, uploadId), "result_set_id");
}

export async function newReviewer(
  name: string,
): Promise<{ email: string; secret: string; userId: string }> {
  const email = `e2e-${name}-${run}@parfocal.test`;
  const secret = `${randomBytes(12).toString("base64url")}Aa1!`;
  const created = await zitadelAdmin("/v2/users/human", {
    method: "POST",
    body: JSON.stringify({
      organization: { orgId: organisation },
      username: email,
      profile: { givenName: "Second", familyName: "Reviewer" },
      email: { email, isVerified: true },
      password: { password: secret, changeRequired: false },
    }),
  });
  const body = (await created.json()) as { userId?: string };
  expect(created.ok, JSON.stringify(body)).toBe(true);
  return { email, secret, userId: body.userId ?? "" };
}

export async function joined(
  browser: Browser,
  researcher: Researcher,
  projectId: string,
  email: string,
  secret?: string,
): Promise<{ context: BrowserContext; page: Page; me: string }> {
  const context = slowed(await browser.newContext());
  const page = await context.newPage();
  await signIn(page, "/setup", email, secret);
  const me = field(await call(page, "GET", "/api/me"), "user_id");
  sql(
    `INSERT INTO memberships (tenant_id, user_id, role) ` +
      `VALUES ('${researcher.tenantId}', '${me}', 'researcher')`,
  );
  sql(
    `INSERT INTO project_members (tenant_id, project_id, user_id, role) ` +
      `VALUES ('${researcher.tenantId}', '${projectId}', '${me}', 'reviewer')`,
  );
  const switched = await call(page, "PUT", "/api/me/workspace", {
    tenant_id: researcher.tenantId,
  });
  expect(switched.status, JSON.stringify(switched.json)).toBe(200);
  return { context, page, me };
}

export function bounds(points: number[][]): number[] {
  const xs = points.map(([x = 0]) => x);
  const ys = points.map(([, y = 0]) => y);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)].map(Math.round);
}

export function unzip(path: string, flag: string, ...members: string[]): string {
  return execFileSync("unzip", [flag, path, ...members], {
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  });
}

export async function uploadSlide(
  page: Page,
  projectId: string,
  folderId: string,
  file: string,
): Promise<string> {
  await page.goto(`/projects/${projectId}/folders/${folderId}/upload`);
  await expect(page.getByTestId("upload-drawer")).toBeVisible({ timeout: 60_000 });
  await page.getByTestId("file-input").setInputFiles(file);
  await expect(page.getByTestId("upload-row")).toHaveAttribute("data-status", "done", {
    timeout: 60_000,
  });
  const upload = sql(
    `SELECT id FROM uploads WHERE project_id = '${projectId}' AND file_name = '${basename(file)}'`,
  );
  return field(await uploadStatus(page, upload), "slide_id");
}

export async function projectWithSlide(
  page: Page,
  name: string,
): Promise<{ projectId: string; folderId: string; slideId: string }> {
  const project = await call(page, "POST", "/api/projects", { name });
  expect(project.status, JSON.stringify(project.json)).toBe(201);
  const projectId = idOf(project);
  const folder = await call(page, "POST", `/api/projects/${projectId}/folders`, { name: "P-1" });
  expect(folder.status, JSON.stringify(folder.json)).toBe(201);
  const folderId = idOf(folder);
  const slideId = await uploadSlide(page, projectId, folderId, fixturePath(SLIDE));
  return { projectId, folderId, slideId };
}

export async function annotateTask(
  page: Page,
  projectId: string,
  slideId: string,
  reviewers: string[],
): Promise<string> {
  const made = await call(page, "POST", `/api/projects/${projectId}/review-tasks`, {
    name: "Draw on this slide",
    kind: "annotate",
    slide_ids: [slideId],
    result_sets: [],
    reviewer_ids: reviewers,
    split: "everyone",
    scope: { kind: "whole-slide" },
    blinded: false,
  });
  expect(made.status, JSON.stringify(made.json)).toBe(201);
  return idOf(made);
}

export async function cellReview(
  page: Page,
  projectId: string,
  slideId: string,
  reviewer: string,
  name: string,
): Promise<string> {
  const setId = await uploadCells(page, projectId, slideId);
  const made = await call(page, "POST", `/api/projects/${projectId}/review-tasks`, {
    name,
    kind: "review",
    slide_ids: [slideId],
    result_sets: [{ slide_id: slideId, result_set_id: setId }],
    reviewer_ids: [reviewer],
    split: "everyone",
    scope: { kind: "random-cells", count: 4 },
    blinded: false,
  });
  expect(made.status, JSON.stringify(made.json)).toBe(201);
  return idOf(made);
}

export const guided = (page: Page) => page.getByTestId("stage-review-objects");

export async function answerWith(page: Page, key: "3" | "4" | "5"): Promise<string> {
  const object = (await guided(page).getAttribute("data-current")) ?? "";
  await page.keyboard.press(key);
  await expect(guided(page)).not.toHaveAttribute("data-current", object);
  return object;
}

interface Question {
  key: string;
  kind: string;
  max?: number;
  options?: string[];
}

function fitting(question: Question): unknown {
  if (question.kind === "scale") return question.max;
  if (question.kind === "choice") return question.options?.[0];
  if (question.kind === "yesno") return true;
  return "Fine";
}

export async function decideAll(page: Page, slide: string, objects: string[]): Promise<void> {
  for (const object of objects) {
    const decided = await call(page, "PUT", `${slide}/decisions/${object}`, { answer: "5" });
    expect(decided.status, JSON.stringify(decided.json)).toBe(200);
  }
}

export async function submit(page: Page, slide: string): Promise<void> {
  const first = await call(page, "POST", `${slide}/submit`);
  if (first.status === 200) return;
  expect(first.status, JSON.stringify(first.json)).toBe(409);
  const left = Reflect.get(first.json ?? {}, "current") as { unanswered_questions: string[] };
  const opinion = await call(page, "GET", `${slide}/opinion`);
  const questions = Reflect.get(opinion.json ?? {}, "questions") as Question[];
  const answers = Object.fromEntries(
    questions
      .filter((question) => left.unanswered_questions.includes(question.key))
      .map((question) => [question.key, fitting(question)]),
  );
  const answered = await call(page, "PUT", `${slide}/opinion`, { answers });
  expect(answered.status, JSON.stringify(answered.json)).toBe(200);
  const submitted = await call(page, "POST", `${slide}/submit`);
  expect(submitted.status, JSON.stringify(submitted.json)).toBe(200);
}
