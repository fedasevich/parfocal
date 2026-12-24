import { HttpResponse, http, type RequestHandler } from "msw";
import type { CoverageBatch, CoverageGrid, SlideCoverage, SlideTissue } from "../generated/api.ts";
import { slides } from "./scenario.ts";

const storageKey = "parfocal.fake.coverage";

type Stored = { slide_id: string; grid: CoverageGrid; seen: number[]; updated_at: string };
type Store = Record<string, Stored>;

let memory: Store = {};

function session(): Storage | null {
  return typeof sessionStorage === "undefined" ? null : sessionStorage;
}

function readStore(): Store {
  const stored = session()?.getItem(storageKey);
  if (stored === null || stored === undefined) return memory;
  return JSON.parse(stored) as Store;
}

function writeStore(store: Store): void {
  memory = store;
  session()?.setItem(storageKey, JSON.stringify(store));
}

export function resetFakeCoverage(): void {
  memory = {};
  session()?.removeItem(storageKey);
}

const sameGrid = (a: CoverageGrid, b: CoverageGrid) =>
  a.cell === b.cell && a.columns === b.columns && a.rows === b.rows;

function base64Of(bytes: readonly number[]): string {
  let text = "";
  for (const byte of bytes) text += String.fromCharCode(byte);
  return btoa(text);
}

const countBits = (bytes: readonly number[]) =>
  bytes.reduce((sum, byte) => {
    let count = 0;
    for (let value = byte; value > 0; value >>= 1) count += value & 1;
    return sum + count;
  }, 0);

export const toSlideCoverage = (stored: Stored): SlideCoverage => ({
  slide_id: stored.slide_id,
  grid: stored.grid,
  seen: base64Of(stored.seen),
  seen_cells: countBits(stored.seen),
  updated_at: stored.updated_at,
});

export function recordFakeCoverage(
  slideId: string,
  batch: CoverageBatch,
  now: Date = new Date(),
): SlideCoverage {
  const store = readStore();
  const total = batch.grid.columns * batch.grid.rows;
  const before = store[slideId];
  const seen =
    before && sameGrid(before.grid, batch.grid)
      ? [...before.seen]
      : Array.from({ length: Math.ceil(total / 8) }, () => 0);
  for (const cell of batch.cells) {
    if (cell >= 0 && cell < total) seen[cell >> 3] = (seen[cell >> 3] ?? 0) | (1 << (cell & 7));
  }
  const next: Stored = { slide_id: slideId, grid: batch.grid, seen, updated_at: now.toISOString() };
  writeStore({ ...store, [slideId]: next });
  return toSlideCoverage(next);
}

const unseenGrid: CoverageGrid = { cell: 64, columns: 16, rows: 12 };

const unseenCoverage = (slideId: string): SlideCoverage => ({
  slide_id: slideId,
  grid: unseenGrid,
  seen: base64Of(Array.from({ length: 24 }, () => 0)),
  seen_cells: 0,
  updated_at: null,
});

const notMeasured = () =>
  HttpResponse.json(
    {
      type: "about:blank",
      title: "The slide has no measured size yet, so coverage has no grid",
      status: 409,
      code: "slide-not-measured",
    },
    { status: 409, headers: { "content-type": "application/problem+json" } },
  );

export const coverageHandlers = (): RequestHandler[] => [
  http.get<{ slideId: string }>("*/api/slides/:slideId/coverage", ({ params }) => {
    const stored = readStore()[params.slideId];
    if (stored) return HttpResponse.json(toSlideCoverage(stored));
    return slides.some((slide) => slide.id === params.slideId)
      ? HttpResponse.json(unseenCoverage(params.slideId))
      : notMeasured();
  }),
  http.post<{ slideId: string }, CoverageBatch>(
    "*/api/slides/:slideId/coverage",
    async ({ params, request }) =>
      HttpResponse.json(recordFakeCoverage(params.slideId, await request.json())),
  ),
];

export const fakeTissueRows: readonly string[] = [
  "####............",
  "####............",
  "####............",
  "###.............",
  "................",
  "###.............",
  "######..........",
  "################",
  "################",
  "################",
  "################",
  "################",
];

export const fakeTissueGrid: CoverageGrid = { cell: 64, columns: 16, rows: 12 };

export function toSlideTissue(slideId: string): SlideTissue {
  const { columns, rows } = fakeTissueGrid;
  const bits = Array.from({ length: Math.ceil((columns * rows) / 8) }, () => 0);
  fakeTissueRows.forEach((line, row) => {
    line.split("").forEach((mark, column) => {
      const index = row * columns + column;
      if (mark === "#") bits[index >> 3] = (bits[index >> 3] ?? 0) | (1 << (index & 7));
    });
  });
  return {
    slide_id: slideId,
    grid: fakeTissueGrid,
    tissue: base64Of(bits),
    tissue_cells: countBits(bits),
  };
}

export const masklessSlidesKey = "parfocal.fake.maskless-slides";

function maskless(slideId: string): boolean {
  const stored = session()?.getItem(masklessSlidesKey);
  if (stored === null || stored === undefined) return false;
  return (JSON.parse(stored) as string[]).includes(slideId);
}

export const thumblessSlidesKey = "parfocal.fake.thumbless-slides";

function thumbless(slideId: string): boolean {
  const stored = session()?.getItem(thumblessSlidesKey);
  if (stored === null || stored === undefined) return false;
  return (JSON.parse(stored) as string[]).includes(slideId);
}

export const croplessSlidesKey = "parfocal.fake.cropless-slides";

function cropless(slideId: string): boolean {
  const stored = session()?.getItem(croplessSlidesKey);
  if (stored === null || stored === undefined) return false;
  return (JSON.parse(stored) as string[]).includes(slideId);
}

function thumbnailSvg(slideId: string): string {
  const hue = Array.from(slideId.split(""), (char) => char.charCodeAt(0)).reduce(
    (sum, code) => (sum * 31 + code) % 360,
    7,
  );
  return [
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 80">',
    '<rect width="120" height="80" fill="#f4f1ee"/>',
    `<ellipse cx="60" cy="40" rx="44" ry="26" fill="hsl(${hue} 45% 72%)"/>`,
    `<ellipse cx="52" cy="36" rx="22" ry="12" fill="hsl(${hue} 50% 58%)"/>`,
    "</svg>",
  ].join("");
}

function cellCropSvg(number: number): string {
  const hue = (number * 47) % 360;
  return [
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">',
    '<rect width="64" height="64" fill="#f3e6ef"/>',
    `<circle cx="32" cy="32" r="13" fill="hsl(${hue} 40% 42%)"/>`,
    "</svg>",
  ].join("");
}

export const tissueHandlers = (): RequestHandler[] => [
  http.get<{ slideId: string }>("*/api/slides/:slideId/tissue", ({ params }) =>
    maskless(params.slideId)
      ? HttpResponse.json({
          slide_id: params.slideId,
          grid: fakeTissueGrid,
          tissue: null,
          tissue_cells: 0,
        } satisfies SlideTissue)
      : HttpResponse.json(toSlideTissue(params.slideId)),
  ),
  ...["*/api/slides/:slideId/thumbnail", "*/api/tenant/study-slides/:slideId/thumbnail"].map(
    (path) =>
      http.get<{ slideId: string }>(path, ({ params }) =>
        thumbless(params.slideId)
          ? new HttpResponse(null, { status: 204 })
          : HttpResponse.text(thumbnailSvg(params.slideId), {
              headers: { "Content-Type": "image/svg+xml" },
            }),
      ),
  ),
  http.get<{ slideId: string; number: string }>(
    "*/api/slides/:slideId/cell-crops/:number",
    ({ params }) =>
      cropless(params.slideId)
        ? new HttpResponse(null, { status: 404 })
        : HttpResponse.text(cellCropSvg(Number(params.number)), {
            headers: { "Content-Type": "image/svg+xml" },
          }),
  ),
];
