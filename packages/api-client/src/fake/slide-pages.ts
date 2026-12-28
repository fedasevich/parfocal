import type { SlidePage, SlideRow } from "../generated/api.ts";

export function slidePageOf(rows: readonly SlideRow[], request: Request): SlidePage {
  const params = new URL(request.url).searchParams;
  const limit = Math.min(Number(params.get("limit") ?? 50), 200);
  const cursor = params.get("cursor");
  const from = cursor === null ? 0 : rows.findIndex((row) => row.id === cursor) + 1;
  const slides = rows.slice(from, from + limit);
  const more = from + limit < rows.length;
  return { slides, next_cursor: more ? (slides.at(-1)?.id ?? null) : null };
}
