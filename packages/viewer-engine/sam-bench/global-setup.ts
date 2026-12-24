import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "vite";
import { crossOriginIsolated } from "../browser/global-setup.ts";
import { serve } from "../test/pixel-source/serve.ts";

export const benchOriginVariable = "SAM_BENCH_ORIGIN";

const pageRoot = fileURLToPath(new URL("./page", import.meta.url));
const outDir = fileURLToPath(new URL("../test-results/sam-bench-page", import.meta.url));

export function modelsDir(): string {
  const configured = process.env["PARFOCAL_MODELS_DIR"];
  if (configured) return join(configured, "onnx");
  const cache = process.env["XDG_CACHE_HOME"] ?? join(homedir(), ".cache");
  return join(cache, "parfocal", "models", "onnx");
}

export function fixturesDir(): string {
  const configured = process.env["PARFOCAL_DATASETS_DIR"];
  if (configured) return join(configured, "smart-select-smoke");
  const cache = process.env["XDG_CACHE_HOME"] ?? join(homedir(), ".cache");
  return join(cache, "parfocal", "datasets", "smart-select-smoke");
}

export function parityDir(): string {
  const configured = process.env["PARFOCAL_DATASETS_DIR"];
  if (configured) return join(configured, "sam-parity");
  const cache = process.env["XDG_CACHE_HOME"] ?? join(homedir(), ".cache");
  return join(cache, "parfocal", "datasets", "sam-parity");
}

export const instansegGraph = "instanseg-fcn.onnx";

export function instansegDir(): string {
  const configured = process.env["PARFOCAL_MODELS_DIR"];
  if (configured) return join(configured, "instanseg", "v0.1.1");
  const cache = process.env["XDG_CACHE_HOME"] ?? join(homedir(), ".cache");
  return join(cache, "parfocal", "models", "instanseg", "v0.1.1");
}

export const instansegPostProcess = "instanseg-postprocess.json";

export function instansegTilesDir(): string {
  const configured = process.env["PARFOCAL_DATASETS_DIR"];
  if (configured) return join(configured, "instanseg-tnbc");
  const cache = process.env["XDG_CACHE_HOME"] ?? join(homedir(), ".cache");
  return join(cache, "parfocal", "datasets", "instanseg-tnbc");
}

export function missingGraphs(graphs: readonly string[]): string[] {
  return graphs.filter((graph) => !existsSync(join(modelsDir(), graph)));
}

export default async function globalSetup(): Promise<() => Promise<void>> {
  await build({
    root: pageRoot,
    base: "./",
    logLevel: "warn",
    worker: { format: "es" },
    build: {
      outDir,
      emptyOutDir: true,
      sourcemap: false,
      chunkSizeWarningLimit: 32768,
      rolldownOptions: {
        input: {
          "sam-variants": join(pageRoot, "sam-variants.html"),
          "smart-select-accuracy": join(pageRoot, "smart-select-accuracy.html"),
          "device-loss": join(pageRoot, "device-loss.html"),
          "sam-parity": join(pageRoot, "sam-parity.html"),
          instanseg: join(pageRoot, "instanseg.html"),
          "instanseg-path": join(pageRoot, "instanseg-path.html"),
        },
      },
    },
  });
  const served = await serve(
    {
      "/app": outDir,
      "/models": modelsDir(),
      "/fixtures": fixturesDir(),
      "/parity": parityDir(),
      "/instanseg": instansegDir(),
      "/instanseg-tiles": instansegTilesDir(),
    },
    { headers: crossOriginIsolated },
  );
  process.env[benchOriginVariable] = served.origin;
  return () => served.close();
}
