import { readFileSync } from "node:fs";
import type { Page } from "@playwright/test";

type ChannelSlide =
  | "synthetic-channels-uint16"
  | "synthetic-mxif-uint16-be"
  | "synthetic-stains-12";

export async function serveChannelSlide(
  page: Page,
  name: ChannelSlide = "synthetic-channels-uint16",
) {
  const slide = readFileSync(
    new URL(`../../../packages/test-fixtures/synthetic/${name}.ome.tiff`, import.meta.url),
  );
  const levels = readFileSync(new URL(`./data/${name}.levels.json`, import.meta.url));
  await page.context().route(/\/(?:tiles|api\/remote-tiles)\/[^/]+\/[^/]+$/, async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith("levels.json")) {
      return route.fulfill({ body: levels, contentType: "application/json" });
    }
    if (!/\.tiff?$/.test(path)) return route.fallback();
    const range = /bytes=(\d*)-(\d*)/.exec(route.request().headers()["range"] ?? "");
    const size = slide.length;
    const from = range?.[1] ? Number(range[1]) : range ? size - Number(range[2]) : 0;
    const to = range?.[1] && range[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
    return route.fulfill({
      status: range ? 206 : 200,
      body: slide.subarray(from, to + 1),
      headers: {
        "Accept-Ranges": "bytes",
        "Content-Type": "image/tiff",
        ...(range ? { "Content-Range": `bytes ${from}-${to}/${size}` } : {}),
      },
    });
  });
}
