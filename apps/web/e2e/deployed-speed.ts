import { existsSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { extname, join } from "node:path";
import { parseArgs } from "node:util";
import { type BrowserContext, chromium } from "@playwright/test";

const USAGE = [
  "Usage: node e2e/deployed-speed.ts [--rounds 7] [--pages home,project] [--state STORAGE_STATE.json]",
  "Opens existing pages of the deployed app one at a time and prints how long a person waits.",
  "Every request that could write is refused in the browser, so no data changes.",
  "The viewer and the task count as ready when the outlines and tools start, before v0.150.8 that was when the slide was calm.",
  "--first PAGE opens one page once and prints it as a first open after a pause.",
  "--detail prints every API request of the last round, --out FILE.json keeps all of them.",
  "--dist DIR takes the web app from a local build and only the API and the tiles from the server.",
  "The browser keeps no files between pages then, so compare such a run only with another one.",
].join("\n");

const { values } = parseArgs({
  options: {
    base: { type: "string", default: "https://app.parfocal.eu" },
    state: { type: "string", default: join(homedir(), ".config/parfocal/agent-session.json") },
    rounds: { type: "string", default: "7" },
    pages: { type: "string", default: "" },
    first: { type: "string", default: "" },
    detail: { type: "boolean", default: false },
    out: { type: "string", default: "" },
    dist: { type: "string", default: "" },
    help: { type: "boolean", default: false },
  },
});

if (values.help) {
  console.log(USAGE);
  process.exit(0);
}

const PROJECT = "Sentinel node metastasis study";
const TASK = "Every state review";
const READY_MS = 90_000;
const SETTLE_MS = 600;

type Named = { id: string; name: string };
type TaskDetail = { slides: { slide_id: string }[] };
type Sign = { css: string; text?: string };
type Target = { name: string; path: string; ready: Sign };
type Call = {
  path: string;
  start: number;
  end: number;
  app: number;
  db: number;
  queries: number;
};
type Visit = { ready: number; calls: Call[]; refused: string[]; firstByte: number };

function timing(header: string, metric: string): number {
  const found = new RegExp(`(?:^|, )${metric};(?:dur=|desc=")([0-9.]+)`).exec(header);
  return Number(found?.[1] ?? 0);
}

function median(numbers: readonly number[]): number {
  const sorted = [...numbers].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  const upper = sorted[middle] ?? 0;
  return sorted.length % 2 === 1 ? upper : ((sorted[middle - 1] ?? 0) + upper) / 2;
}

function spread(numbers: readonly number[]): string {
  const rounded = numbers.map(Math.round);
  return `${Math.round(median(numbers))} (${Math.min(...rounded)} to ${Math.max(...rounded)})`;
}

function refuseWrites(): void {
  const send = window.fetch.bind(window);
  window.fetch = (input, init) => {
    const method = init?.method ?? (input instanceof Request ? input.method : "GET");
    if (method.toUpperCase() === "GET" || method.toUpperCase() === "HEAD") return send(input, init);
    console.debug(`refused ${method}`);
    return Promise.reject(new TypeError("Writes are refused while measuring"));
  };
  navigator.sendBeacon = () => {
    console.debug("refused beacon");
    return false;
  };
}

async function read<T>(context: BrowserContext, path: string): Promise<T> {
  const response = await context.request.get(`${values.base}${path}`);
  if (!response.ok()) throw new Error(`${path} answered ${response.status()}`);
  const body: unknown = await response.json();
  return body as T;
}

function named(items: readonly Named[], name: string): Named {
  const found = items.find((item) => item.name === name);
  if (!found) throw new Error(`${name} is not in the seeded workspace`);
  return found;
}

async function serveBuild(context: BrowserContext, dist: string): Promise<void> {
  const served = /^\/(?:api|tiles|rt|models|data)\//;
  await context.route(
    (url) => url.origin === values.base && !served.test(url.pathname),
    (route) => {
      const { pathname } = new URL(route.request().url());
      const file = join(dist, pathname);
      const known = extname(pathname) !== "" && existsSync(file);
      return route.fulfill({ path: known ? file : join(dist, "index.html") });
    },
  );
}

async function targets(context: BrowserContext): Promise<Target[]> {
  const project = named(await read<Named[]>(context, "/api/projects"), PROJECT);
  const tasks = await read<Named[]>(context, `/api/projects/${project.id}/review-tasks`);
  const task = named(tasks, TASK);
  const detail = await read<TaskDetail>(context, `/api/review-tasks/${task.id}`);
  const slide = detail.slides[0]?.slide_id;
  if (!slide) throw new Error(`${TASK} has no slide`);
  const stage = { css: '[data-testid="slide-stage"][data-renderer-route]' };
  return [
    { name: "home", path: "/", ready: { css: "main a, main button", text: PROJECT } },
    {
      name: "project",
      path: `/projects/${project.id}`,
      ready: { css: 'main a[href*="/slides/"]' },
    },
    { name: "viewer", path: `/projects/${project.id}/slides/${slide}`, ready: stage },
    { name: "task", path: `/tasks/${task.id}`, ready: stage },
    { name: "evaluation", path: `/tasks/${task.id}/evaluation`, ready: { css: "main table" } },
  ];
}

async function visit(context: BrowserContext, target: Target): Promise<Visit> {
  const page = await context.newPage();
  const refused: string[] = [];
  const finished: Promise<Call | null>[] = [];
  let opened = 0;
  let firstByte = 0;
  page.on("console", (message) => {
    if (message.text().startsWith("refused ")) refused.push(message.text());
  });
  page.on("request", (request) => {
    if (request.method() !== "GET") refused.push(`SENT ${request.method()} ${request.url()}`);
  });
  page.on("requestfinished", (request) => {
    const path = new URL(request.url()).pathname;
    if (request.isNavigationRequest()) firstByte = request.timing().responseStart;
    if (!path.startsWith("/api/")) return;
    const { startTime, responseStart, responseEnd } = request.timing();
    finished.push(
      request.response().then((response) => {
        const header = response?.headers()["server-timing"] ?? "";
        return {
          path,
          start: startTime - opened,
          end: startTime - opened + Math.max(responseStart, responseEnd),
          app: timing(header, "app"),
          db: timing(header, "db"),
          queries: timing(header, "queries"),
        };
      }),
    );
  });
  opened = Date.now();
  await page.goto(`${values.base}${target.path}`, { waitUntil: "commit", timeout: READY_MS });
  const shownAt = await page.waitForFunction(
    ({ css, text }) => {
      const shown = [...document.querySelectorAll<HTMLElement>(css)].some(
        (item) => item.offsetHeight > 0 && (item.textContent ?? "").includes(text ?? ""),
      );
      return shown ? performance.timeOrigin + performance.now() : 0;
    },
    target.ready,
    { polling: "raf", timeout: READY_MS },
  );
  const ready = (await shownAt.jsonValue()) - opened;
  await page.waitForTimeout(SETTLE_MS);
  const calls = (await Promise.all(finished)).filter((call) => call !== null);
  await page.close();
  return { ready, calls: calls.sort((a, b) => a.start - b.start), refused, firstByte };
}

const fromBrowserCache = (call: Call) => call.end - call.start < call.app;

function chain(calls: readonly Call[], ready: number): Call[] {
  const before = calls.filter((call) => call.end <= ready && !fromBrowserCache(call));
  const links: Call[] = [];
  let limit = ready;
  while (true) {
    const last = before.filter((call) => call.end <= limit).sort((a, b) => b.end - a.end)[0];
    if (!last) return links.reverse();
    links.push(last);
    limit = last.start;
  }
}

function sum(calls: readonly Call[], pick: (call: Call) => number): number {
  return calls.reduce((total, call) => total + pick(call), 0);
}

function shares(result: Visit) {
  const links = chain(result.calls, result.ready);
  const waited = sum(links, (call) => call.end - call.start);
  const app = sum(links, (call) => call.app);
  const db = sum(links, (call) => call.db);
  return {
    links: links.length,
    browser: result.ready - waited,
    network: waited - app,
    api: app - db,
    db,
  };
}

function report(name: string, visits: readonly Visit[]): void {
  const parts = visits.map(shares);
  const of = (pick: (part: ReturnType<typeof shares>) => number) => spread(parts.map(pick));
  console.log(
    `| ${name} | ${spread(visits.map((one) => one.ready))} | ${of((part) => part.browser)} | ${of((part) => part.network)} | ${of((part) => part.api)} | ${of((part) => part.db)} | ${median(parts.map((part) => part.links))} | ${median(visits.map((one) => one.calls.length))} |`,
  );
  const last = visits.at(-1);
  if (!values.detail || !last) return;
  const links = new Set(chain(last.calls, last.ready));
  for (const call of last.calls) {
    console.log(
      `${links.has(call) ? "*" : " "} ${Math.round(call.start)} to ${Math.round(call.end)} app ${call.app} db ${call.db} queries ${call.queries} ${call.path}`,
    );
  }
  console.log(
    `  document after ${Math.round(last.firstByte)} ms, refused ${last.refused.join(", ")}`,
  );
}

const HEADER = [
  "| Page | Ready, ms | Browser and files | Network and queue | API code | Database | Chain | API calls |",
  "|---|---|---|---|---|---|---|---|",
].join("\n");

const browser = await chromium.launch({ channel: "chrome" });
try {
  const context = await browser.newContext({
    storageState: values.state,
    viewport: { width: 1440, height: 900 },
  });
  await context.addInitScript(refuseWrites);
  if (values.dist) await serveBuild(context, values.dist);
  if (values.first) {
    const known: Target = {
      name: values.first,
      path: "/",
      ready: { css: "main a, main button", text: PROJECT },
    };
    const result = await visit(context, known);
    console.log(HEADER);
    report(`${values.first}, first open`, [result]);
    if (values.out) writeFileSync(values.out, JSON.stringify({ [values.first]: [result] }));
  } else {
    const wanted = values.pages.split(",").filter(Boolean);
    const all = (await targets(context)).filter(
      (target) => wanted.length === 0 || wanted.includes(target.name),
    );
    const results = new Map<string, Visit[]>(all.map((target) => [target.name, []]));
    for (const target of all) await visit(context, target);
    for (let round = 0; round < Number(values.rounds); round += 1) {
      for (const target of all) results.get(target.name)?.push(await visit(context, target));
    }
    console.log(HEADER);
    for (const [name, visits] of results) report(name, visits);
    if (values.out) writeFileSync(values.out, JSON.stringify(Object.fromEntries(results)));
  }
} finally {
  await browser.close();
}
