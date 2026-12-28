import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { QueryClient } from "@tanstack/react-query";
import { everySlideOptions } from "../src/every-slide.ts";

const realFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = realFetch;
});

const serve = (answer: (from: number) => { count: number; next: string | null }) => {
  const asked: string[] = [];
  globalThis.fetch = (input) => {
    const url = new URL(input instanceof Request ? input.url : String(input), "http://localhost");
    asked.push(url.search);
    const from = Number(url.searchParams.get("cursor") ?? 0);
    const { count, next } = answer(from);
    const slides = Array.from({ length: count }, (_, at) => ({ id: `s${from + at}` }));
    return Promise.resolve(
      new Response(JSON.stringify({ slides, next_cursor: next }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
  };
  return asked;
};

const readAll = () =>
  new QueryClient().infiniteQuery({
    ...everySlideOptions({ project_id: "p" }),
    pages: 10,
  });

test("a project with 450 slides is listed whole, page after page", async () => {
  const asked = serve((from) => ({
    count: Math.min(200, 450 - from),
    next: from + 200 < 450 ? String(from + 200) : null,
  }));
  const found = await readAll();
  assert.deepEqual(asked, [
    "?project_id=p&limit=200",
    "?project_id=p&limit=200&cursor=200",
    "?project_id=p&limit=200&cursor=400",
  ]);
  assert.equal(new Set(found.pages.flatMap((page) => page.slides).map((row) => row.id)).size, 450);
});

test("an empty page ends the list", async () => {
  const asked = serve(() => ({ count: 0, next: "again" }));
  await readAll();
  assert.equal(asked.length, 1);
});
