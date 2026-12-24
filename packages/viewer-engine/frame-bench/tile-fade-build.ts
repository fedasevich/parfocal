import { fileURLToPath } from "node:url";
import { build } from "vite";

const name = process.argv[2] ?? "after";
const page = fileURLToPath(new URL("./page", import.meta.url));

await build({
  root: page,
  base: "./",
  configFile: false,
  logLevel: "error",
  worker: { format: "es" },
  build: {
    outDir: fileURLToPath(new URL(`../node_modules/.cache/tile-fade/${name}`, import.meta.url)),
    emptyOutDir: true,
    chunkSizeWarningLimit: 4096,
    rolldownOptions: {
      input: { bench: `${page}/tile-fade-bench.html`, opacity: `${page}/object-opacity.html` },
    },
  },
});
