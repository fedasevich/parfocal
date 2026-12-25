import assert from "node:assert/strict";
import { test } from "node:test";
import type { SlideRow } from "@parfocal/api-client";
import { everySlideRow } from "../src/viewer/project-slide-rows.ts";

const rows = (from: number, count: number) =>
  Array.from({ length: count }, (_, at) => ({ id: `s${from + at}` }) as SlideRow);

test("a project with 450 slides is listed whole, page after page", async () => {
  const asked: (string | undefined)[] = [];
  const found = await everySlideRow((cursor) => {
    asked.push(cursor);
    const from = Number(cursor ?? 0);
    const next = from + 200;
    return Promise.resolve({
      slides: rows(from, Math.min(200, 450 - from)),
      next_cursor: next < 450 ? String(next) : null,
    });
  });
  assert.deepEqual(asked, [undefined, "200", "400"]);
  assert.equal(new Set(found.map((row) => row.id)).size, 450);
});

test("an empty page ends the list", async () => {
  let asked = 0;
  await everySlideRow(() => {
    asked += 1;
    return Promise.resolve({ slides: [], next_cursor: "again" });
  });
  assert.equal(asked, 1);
});
