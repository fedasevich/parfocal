import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, test } from "node:test";
import {
  ApiError,
  getGetProjectOverviewQueryOptions,
  getGetReviewTaskQueryKey,
} from "@parfocal/api-client";
import { QueryObserver } from "@tanstack/react-query";
import { createQueryClient } from "../src/query-client.ts";
import {
  aheadLifetimeMs,
  askAhead,
  justAskedMs,
  myTasksAskedAhead,
} from "../src/session/ask-ahead.ts";
import type { SeenBefore } from "../src/session/seen-before.ts";

const project = "602d5961-0879-4b08-8571-e9c6faacad5f";
const slide = "ff18d819-7483-4fa1-ac97-23c12f8cadee";
const task = "85c4b2fd-9120-4dba-a2ea-c3cf0534eeec";

const known: SeenBefore = [
  "someone",
  `/api/projects/${project}/overview`,
  `/api/review-tasks/${task}/evaluation`,
];

const realFetch = globalThis.fetch;
let asked: string[] = [];
let status = 200;

beforeEach(() => {
  asked = [];
  status = 200;
  globalThis.fetch = (input) => {
    const url = new URL(input instanceof Request ? input.url : String(input), "http://localhost");
    asked.push(`${url.pathname}${url.search}`);
    return Promise.resolve(
      new Response("[]", { status, headers: { "Content-Type": "application/json" } }),
    );
  };
});

afterEach(async () => {
  await settled();
  globalThis.fetch = realFetch;
  for (const client of clients) client.clear();
  clients = [];
});

let clients: ReturnType<typeof createQueryClient>[] = [];

const newClient = (...reports: Parameters<typeof createQueryClient>) => {
  const client = createQueryClient(...reports);
  clients.push(client);
  return client;
};

const settled = () => new Promise((resolve) => setTimeout(resolve, 20));

const askedAt = (pathname: string, search = "") => {
  asked = [];
  askAhead(newClient(), { pathname, search }, known);
  return [...asked].sort();
};

test("a page asks for its own data beside the question who is signed in", () => {
  assert.deepEqual(askedAt("/"), [
    "/api/me",
    "/api/me/checklist",
    "/api/me/home",
    "/api/me/setting-layers",
    "/api/projects",
  ]);
  assert.deepEqual(askedAt(`/projects/${project}`), [
    "/api/me",
    `/api/me/slides?project_id=${project}&limit=200`,
    `/api/projects/${project}`,
    `/api/projects/${project}/overview`,
    `/api/projects/${project}/slides`,
  ]);
  assert.deepEqual(askedAt(`/tasks/${task}`), [
    "/api/me",
    "/api/me/availability",
    "/api/me/review-tasks",
    "/api/me/setting-layers",
    `/api/review-tasks/${task}`,
    "/api/tenant/members",
    "/api/tenant/session-policy",
  ]);
  assert.deepEqual(askedAt(`/tasks/${task}/evaluation`), [
    "/api/me",
    `/api/review-tasks/${task}`,
    `/api/review-tasks/${task}/disagreement-queue`,
    `/api/review-tasks/${task}/evaluation`,
    `/api/review-tasks/${task}/evaluation-changes`,
    `/api/review-tasks/${task}/evaluation-report`,
    `/api/review-tasks/${task}/evaluation-versions`,
    `/api/review-tasks/${task}/report-layout`,
  ]);
});

test("a slide address asks at once for what every kind of task shows", () => {
  const paths = askedAt(`/projects/${project}/slides/${slide}`, `?task=${task}`);
  assert.ok(paths.includes(`/api/review-tasks/${task}`));
  assert.ok(paths.includes(`/api/review-tasks/${task}/slides/${slide}/objects`));
  assert.ok(paths.includes(`/api/projects/${project}`));
  assert.ok(paths.includes(`/api/slides/${slide}/tile-access`));
  assert.deepEqual(
    paths.filter((path) => /decisions|opinion|result-sets|annotations|layer-groups/.test(path)),
    [],
  );
});

test("a review mode in the address asks for the answers beside the task", () => {
  const paths = askedAt(`/projects/${project}/slides/${slide}`, `?task=${task}&mode=guided`);
  assert.ok(paths.includes(`/api/review-tasks/${task}/slides/${slide}/decisions`));
  assert.ok(paths.includes(`/api/review-tasks/${task}/slides/${slide}/opinion`));
  assert.ok(!paths.some((path) => path.includes("result-sets")));
});

test("other pages ask only who is signed in, and public pages ask nothing", () => {
  assert.deepEqual(askedAt("/projects/new"), ["/api/me"]);
  assert.deepEqual(askedAt(`/projects/${project}/slides/${slide}`, "?task=../me"), ["/api/me"]);
  assert.deepEqual(askedAt("/sign-in"), []);
});

test("a page that opens uses the answer asked ahead and does not ask again", async () => {
  const client = newClient();
  askAhead(client, { pathname: `/tasks/${task}`, search: "" }, known);
  await settled();
  const before = asked.length;
  await myTasksAskedAhead();
  assert.equal(asked.length, before);
  await myTasksAskedAhead();
  assert.equal(asked.length, before + 1);
  assert.equal(client.getQueryState(getGetReviewTaskQueryKey(task))?.status, "success");
});

test("the project page does not ask for an overview again that it got a moment ago", async () => {
  const page = readFileSync(
    new URL("../src/screens/project/project-page.tsx", import.meta.url),
    "utf8",
  );
  assert.match(page, /useGetProjectOverview\(projectId, \{\s*query: \{ staleTime: justAskedMs/);
  const client = newClient();
  askAhead(client, { pathname: `/projects/${project}`, search: "" }, known);
  await settled();
  const before = asked.length;
  const stop = new QueryObserver(client, {
    ...getGetProjectOverviewQueryOptions(project),
    staleTime: justAskedMs,
  }).subscribe(() => {});
  await settled();
  stop();
  assert.equal(asked.length, before);
});

test("an old or refused answer about my tasks is asked for again", async () => {
  askAhead(newClient(), { pathname: `/tasks/${task}`, search: "" }, known);
  await settled();
  const before = asked.length;
  await myTasksAskedAhead(undefined, Date.now() + aheadLifetimeMs + 1);
  assert.equal(asked.length, before + 1);
  status = 403;
  askAhead(newClient(), { pathname: `/tasks/${task}`, search: "" }, known);
  await settled();
  status = 200;
  assert.equal((await myTasksAskedAhead()).status, 200);
});

test("only the question who is signed in reports a refusal, until a page shows the answer", async () => {
  status = 401;
  const reported: unknown[] = [];
  const client = newClient(undefined, (_error, queryKey) => reported.push(queryKey?.[0]));
  askAhead(client, { pathname: `/tasks/${task}/evaluation`, search: "" }, known);
  await settled();
  assert.deepEqual(reported, ["/api/me"]);
  const observer = new QueryObserver(client, {
    queryKey: getGetReviewTaskQueryKey(task),
    queryFn: () => Promise.reject(new ApiError("unauthenticated", 401)),
  });
  const stop = observer.subscribe(() => {});
  await settled();
  stop();
  assert.deepEqual(reported, ["/api/me", `/api/review-tasks/${task}`]);
});

test("the app asks ahead before it draws", () => {
  const main = readFileSync(new URL("../src/main.tsx", import.meta.url), "utf8");
  const ahead = main.indexOf("askAhead(queryClient, window.location)");
  assert.ok(ahead > 0);
  assert.ok(ahead < main.indexOf("createRoot(container"));
});

test("a device nobody signed in on asks only who is signed in", () => {
  askAhead(newClient(), { pathname: "/", search: "" }, [""]);
  assert.deepEqual(asked, ["/api/me"]);
});

test("a page that was never answered to this person is not asked ahead", () => {
  const stranger: SeenBefore = ["someone"];
  askAhead(newClient(), { pathname: `/projects/${project}`, search: "" }, stranger);
  askAhead(newClient(), { pathname: `/tasks/${task}/evaluation`, search: "" }, stranger);
  assert.ok(asked.includes("/api/me"));
  assert.deepEqual(
    asked.filter((path) => /\/(overview|evaluation)$/.test(path)),
    [],
  );
});
