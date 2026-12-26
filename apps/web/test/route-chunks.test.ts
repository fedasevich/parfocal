import assert from "node:assert/strict";
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { build } from "vite";
import { checkBudget } from "../../../scripts/perf-budgets.ts";

const root = fileURLToPath(new URL("..", import.meta.url));

interface Built {
  names: string[];
  initial: string[];
  gzipBytes: (name: string) => number;
  withPage: (page: string) => string[];
}

const staticImport = /(?:from|import)\s*["']\.\/([^"']+\.js)["']/g;

function everythingBehind(start: string, imports: Map<string, string[]>): string[] {
  const seen = new Set([start]);
  for (const name of seen) for (const next of imports.get(name) ?? []) seen.add(next);
  return [...seen];
}

async function buildProd(): Promise<{ built: Built; cleanup: () => Promise<void> }> {
  const outDir = await mkdtemp(join(tmpdir(), "web-chunks-"));
  process.env["PARFOCAL_PUBLIC_APP_ENV"] = "prod";
  try {
    await build({ root, logLevel: "silent", build: { outDir, emptyOutDir: true } });
  } finally {
    delete process.env["PARFOCAL_PUBLIC_APP_ENV"];
  }
  const html = await readFile(join(outDir, "index.html"), "utf8");
  const initial = [...html.matchAll(/(?:src|href)="\/(assets\/[^"]+\.(?:js|css))"/g)].map(
    (match) => match[1] ?? "",
  );
  const names = (await readdir(join(outDir, "assets"))).map((name) => `assets/${name}`);
  const sizes = new Map<string, number>();
  const imports = new Map<string, string[]>();
  for (const name of names.filter((entry) => /\.(?:js|css)$/.test(entry))) {
    const content = await readFile(join(outDir, name));
    sizes.set(name, gzipSync(content).length);
    const found = [...content.toString("utf8").matchAll(staticImport)];
    imports.set(
      name,
      found.map((match) => `assets/${match[1] ?? ""}`),
    );
  }
  return {
    built: {
      names,
      initial,
      gzipBytes: (name) => sizes.get(name) ?? 0,
      withPage: (page) => {
        const starts = [...imports.keys()].filter((name) => name.startsWith(`assets/${page}`));
        assert.ok(starts.length > 0, `no ${page} chunk exists`);
        return [...new Set(starts.flatMap((start) => everythingBehind(start, imports)))];
      },
    },
    cleanup: () => rm(outDir, { recursive: true, force: true }),
  };
}

const splitChunks = [
  "viewer-engine-",
  "projects._projectId.slides._slideId-",
  "admin-",
  "tasks._taskId.evaluation-",
  "my-work-",
  "settings._section-",
  "home-screen-",
];

const pagesWithoutViewer = [
  "home-screen-",
  "my-work-",
  "projects._projectId.index-",
  "tasks._taskId.evaluation-",
  "tasks._taskId.dataset-",
  "admin-",
  "ai-runs-",
];

test("the first page loads no viewer engine and no other route, and every bundle stays under its budget", async () => {
  const { built, cleanup } = await buildProd();
  try {
    for (const chunk of splitChunks) {
      assert.ok(
        built.names.some((name) => name.includes(chunk)),
        `no ${chunk} chunk exists, so the route is not split`,
      );
      assert.ok(
        !built.initial.some((name) => name.includes(chunk)),
        `${chunk} is loaded with the first page`,
      );
    }
    for (const name of built.initial) {
      assert.doesNotMatch(name, /zstd|blosc|lz4|openjpeg|lerc/);
    }
    assert.deepEqual(
      built.names.filter((name) => /\/(?:cs|en-XA)-/.test(name)),
      [],
      "a language nobody can choose is in the production build",
    );
    for (const page of pagesWithoutViewer) {
      assert.deepEqual(
        built.withPage(page).filter((name) => name.includes("viewer-engine-")),
        [],
        `${page} loads the viewer engine, which it does not show`,
      );
    }
    const projectPage = built
      .withPage("projects._projectId.index-")
      .reduce((sum, name) => sum + built.gzipBytes(name), 0);
    console.log(`gzip bytes: project page ${projectPage}`);
    await checkBudget("web.project-page-gzip-bytes", projectPage);
    const firstPage = built.initial.reduce((sum, name) => sum + built.gzipBytes(name), 0);
    const viewerEngine = built.names
      .filter((name) => name.includes("viewer-engine-"))
      .reduce((sum, name) => sum + built.gzipBytes(name), 0);
    const allCode = built.names.reduce((sum, name) => sum + built.gzipBytes(name), 0);
    console.log(
      `gzip bytes: first page ${firstPage}, viewer engine ${viewerEngine}, all JS and CSS ${allCode}`,
    );
    await checkBudget("web.first-page-gzip-bytes", firstPage);
    await checkBudget("web.viewer-engine-gzip-bytes", viewerEngine);
    await checkBudget("web.all-code-gzip-bytes", allCode);
  } finally {
    await cleanup();
  }
});
