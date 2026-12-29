import { execFileSync } from "node:child_process";
import { createHash, X509Certificate } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, statSync } from "node:fs";
import { createSecureServer, type Http2ServerRequest, type Http2ServerResponse } from "node:http2";
import { tmpdir } from "node:os";
import { extname, join, normalize } from "node:path";
import { brotliCompressSync, constants } from "node:zlib";
import { fakeApiHandlers } from "@parfocal/api-client/fake";
import { chromium, type Page } from "@playwright/test";
import { getResponse } from "msw";
import { fixtureTilesWithDevTools } from "../vite/dev-tiles.ts";

const [dist, rounds = "5"] = process.argv.slice(2);
if (dist === undefined) throw new Error("usage: node e2e/first-visit.ts BUILT_APP [rounds]");

const port = Number(process.env["PARFOCAL_E2E_PORT"] ?? 5281);
const origin = `https://localhost:${port}`;
const slideAddress =
  "/projects/00000000-0000-4000-8003-000000000007/slides/00000000-0000-4000-8005-000000000001";

const types: Record<string, string> = {
  ".css": "text/css",
  ".html": "text/html",
  ".js": "text/javascript",
  ".json": "application/json",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".wasm": "application/wasm",
  ".webp": "image/webp",
  ".woff2": "font/woff2",
};

type Middleware = (request: unknown, response: unknown, next: () => void) => void;
let tiles: Middleware = (_request, _response, next) => next();
const tilePlugin = fixtureTilesWithDevTools(true) as unknown as {
  configurePreviewServer: (server: { middlewares: { use: (use: Middleware) => void } }) => void;
};
tilePlugin.configurePreviewServer({
  middlewares: {
    use: (use) => {
      tiles = use;
    },
  },
});

const handlers = fakeApiHandlers("all");
const compressed = new Map<string, Buffer>();

function brotli(file: string): Buffer {
  const made = compressed.get(file);
  if (made !== undefined) return made;
  const bytes = brotliCompressSync(readFileSync(file), {
    params: { [constants.BROTLI_PARAM_QUALITY]: 4 },
  });
  compressed.set(file, bytes);
  return bytes;
}

let signedOut = false;

async function answerApi(request: Http2ServerRequest, response: Http2ServerResponse) {
  const chunks: Buffer[] = [];
  for await (const chunk of request) chunks.push(chunk as Buffer);
  const headers = Object.entries(request.headers).flatMap(([name, value]): [string, string][] =>
    name.startsWith(":") || value === undefined ? [] : [[name, String(value)]],
  );
  const path = new URL(request.url, origin).pathname;
  const asked = new Request(new URL(request.url, origin), {
    method: request.method,
    headers,
    ...(chunks.length > 0 ? { body: Buffer.concat(chunks) } : {}),
  });
  const answer =
    signedOut && path === "/api/me"
      ? Response.json({ title: "Unauthorized", status: 401 }, { status: 401 })
      : await getResponse(handlers, asked);
  if (answer === undefined) {
    response.writeHead(404);
    response.end();
    return;
  }
  const body = Buffer.from(await answer.arrayBuffer());
  const packed = brotliCompressSync(body, { params: { [constants.BROTLI_PARAM_QUALITY]: 4 } });
  response.writeHead(answer.status, {
    "content-type": answer.headers.get("content-type") ?? "application/json",
    "content-encoding": "br",
    "cache-control": "no-store",
  });
  response.end(packed);
}

function sendApp(request: Http2ServerRequest, response: Http2ServerResponse) {
  const path = new URL(request.url, origin).pathname;
  let file = join(dist as string, normalize(path));
  if (!existsSync(file) || !statSync(file).isFile()) file = join(dist as string, "index.html");
  const extension = extname(file);
  const packed = [".css", ".html", ".js", ".json", ".svg", ".wasm"].includes(extension);
  response.writeHead(200, {
    "content-type": types[extension] ?? "application/octet-stream",
    "cache-control": path.startsWith("/assets/")
      ? "public, max-age=31536000, immutable"
      : "no-cache",
    "cross-origin-opener-policy": "same-origin",
    "cross-origin-embedder-policy": "credentialless",
    ...(packed ? { "content-encoding": "br" } : {}),
  });
  response.end(packed ? brotli(file) : readFileSync(file));
}

const keys = mkdtempSync(join(tmpdir(), "parfocal-first-visit-"));
execFileSync(
  "openssl",
  [
    ..."req -x509 -newkey rsa:2048 -nodes -days 2 -subj /CN=localhost -addext".split(" "),
    "subjectAltName=DNS:localhost",
    "-keyout",
    join(keys, "key.pem"),
    "-out",
    join(keys, "cert.pem"),
  ],
  { stdio: "ignore" },
);
const cert = readFileSync(join(keys, "cert.pem"));
const spki = createHash("sha256")
  .update(new X509Certificate(cert).publicKey.export({ type: "spki", format: "der" }))
  .digest("base64");

const server = createSecureServer(
  { key: readFileSync(join(keys, "key.pem")), cert, allowHTTP1: true },
  (request, response) => {
    tiles(request, response, () => {
      if (new URL(request.url, origin).pathname.startsWith("/api/")) {
        void answerApi(request, response);
      } else sendApp(request, response);
    });
  },
);
await new Promise<void>((resolve) => server.listen(port, resolve));

const lines = {
  fast: { latency: 20, download: 50_000_000, upload: 20_000_000 },
  slow: { latency: 150, download: 1_600_000, upload: 750_000 },
} as const;

const screens = {
  "sign-in": { path: "/sign-in", out: true, usable: "#root input:not([disabled])" },
  home: { path: "/", out: false, usable: "#root main h1" },
  slide: {
    path: slideAddress,
    out: false,
    usable: '[data-testid="slide-stage"][data-state="ready"]',
  },
} as const;

interface Visit {
  fcp: number;
  usable: number;
  bytes: Record<string, number>;
  files: number;
}

async function visit(page: Page, path: string): Promise<Visit> {
  const session = await page.context().newCDPSession(page);
  const kinds = new Map<string, string>();
  const bytes: Record<string, number> = {};
  let files = 0;
  let last = Date.now();
  session.on("Network.requestWillBeSent", () => {
    last = Date.now();
  });
  session.on("Network.responseReceived", ({ requestId, type, response }) => {
    kinds.set(requestId, response.url.includes("/api/") ? "Api" : type);
  });
  session.on("Network.loadingFinished", ({ requestId, encodedDataLength }) => {
    last = Date.now();
    const kind = kinds.get(requestId) ?? "Other";
    bytes[kind] = (bytes[kind] ?? 0) + encodedDataLength;
    if (encodedDataLength > 0) files += 1;
  });
  await session.send("Network.enable");
  const line = lines[current];
  await session.send("Network.emulateNetworkConditions", {
    offline: false,
    latency: line.latency,
    downloadThroughput: line.download / 8,
    uploadThroughput: line.upload / 8,
  });
  await page.goto(`${origin}${path}`, { waitUntil: "commit" });
  await page.waitForFunction(() => (window as { usableAt?: number }).usableAt !== undefined, null, {
    timeout: 60_000,
  });
  const usable = await page.evaluate(() => (window as { usableAt?: number }).usableAt ?? 0);
  const fcp = await page.evaluate(
    () => performance.getEntriesByName("first-contentful-paint")[0]?.startTime ?? 0,
  );
  const settledBy = Date.now() + 10_000;
  while (Date.now() - last < 1_000 && Date.now() < settledBy) await page.waitForTimeout(100);
  await session.detach();
  return { fcp, usable, bytes, files };
}

const median = (values: number[]) =>
  [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)] ?? 0;

function summary(visits: Visit[]) {
  const kinds = [...new Set(visits.flatMap((one) => Object.keys(one.bytes)))].sort();
  return {
    fcpMs: Math.round(median(visits.map((one) => one.fcp))),
    usableMs: Math.round(median(visits.map((one) => one.usable))),
    files: median(visits.map((one) => one.files)),
    totalKB:
      Math.round(
        median(visits.map((one) => Object.values(one.bytes).reduce((a, b) => a + b, 0))) / 100,
      ) / 10,
    kB: Object.fromEntries(
      kinds.map((kind) => [
        kind,
        Math.round(median(visits.map((one) => one.bytes[kind] ?? 0)) / 100) / 10,
      ]),
    ),
  };
}

let current: keyof typeof lines = "fast";
const browser = await chromium.launch({
  channel: "chrome",
  args: [`--ignore-certificate-errors-spki-list=${spki}`],
});

for (const [name, screen] of Object.entries(screens)) {
  signedOut = screen.out;
  for (const line of Object.keys(lines) as (keyof typeof lines)[]) {
    current = line;
    const cold: Visit[] = [];
    const warm: Visit[] = [];
    for (let round = 0; round < Number(rounds); round += 1) {
      const profile = mkdtempSync(join(tmpdir(), "parfocal-profile-"));
      const context = await chromium.launchPersistentContext(profile, {
        channel: "chrome",
        args: [`--ignore-certificate-errors-spki-list=${spki}`],
        viewport: { width: 1440, height: 900 },
        locale: "en-GB",
      });
      await context.addInitScript((selector) => {
        const look = () => {
          const found = document.querySelector(selector);
          if (found?.checkVisibility() && !document.querySelector('[data-slot="skeleton"]')) {
            (window as { usableAt?: number }).usableAt = performance.now();
          } else requestAnimationFrame(look);
        };
        requestAnimationFrame(look);
      }, screen.usable);
      for (const visits of [cold, warm]) {
        const page = await context.newPage();
        visits.push(await visit(page, screen.path));
        await page.close();
      }
      await context.close();
    }
    console.log(JSON.stringify({ screen: name, line, cold: summary(cold), warm: summary(warm) }));
  }
}

await browser.close();
server.close();
