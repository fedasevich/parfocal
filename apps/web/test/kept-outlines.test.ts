import assert from "node:assert/strict";
import { test } from "node:test";
import type { Ring } from "../src/annotations/ai-edit.ts";
import { createKeptOutlines } from "../src/viewer/kept-outlines.ts";

const ring: Ring = [
  [0, 0],
  [4, 0],
  [4, 4],
];

function memory() {
  const values = new Map<string, string>();
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => void values.set(key, value),
    removeItem: (key: string) => void values.delete(key),
  };
}

test("an outline that was not saved is still there after the window closed", () => {
  const storage = memory();
  createKeptOutlines(() => storage).keep("me/task/slide", "T3", ring);
  const reopened = createKeptOutlines(() => storage);
  assert.deepEqual(
    reopened.of("me/task/slide").map(({ object, ring: kept }) => ({ object, kept })),
    [{ object: "T3", kept: ring }],
  );
  assert.deepEqual(reopened.of("other/task/slide"), []);
});

test("a drawing that only has its first points is kept, and a damaged one is dropped", () => {
  const storage = memory();
  const sketch = { alone: true, points: [[1, 2]] as const };
  createKeptOutlines(() => storage).keep("place", "T3", [], sketch);
  assert.deepEqual(createKeptOutlines(() => storage).of("place")[0]?.sketch, sketch);
  const raw = storage.getItem("parfocal.outline-drafts") ?? "";
  storage.setItem("parfocal.outline-drafts", raw.replace("[[1,2]]", "[]"));
  assert.deepEqual(createKeptOutlines(() => storage).of("place"), []);
});

test("a sent outline goes when it is saved and stays when it is refused", () => {
  const storage = memory();
  const kept = createKeptOutlines(() => storage);
  kept.keep("place", "T3", ring);
  kept.keep("place", "T4", ring);
  kept.keep("place", "T5", ring);
  kept.send("place", "T3");
  kept.send("place", "T4");
  kept.refuse("place", "T4");
  kept.settle("place");
  assert.deepEqual(
    kept
      .of("place")
      .map((item) => item.object)
      .sort(),
    ["T4", "T5"],
  );
  kept.drop("place", "T4");
  kept.drop("place", "T5");
  assert.equal(storage.getItem("parfocal.outline-drafts"), null);
});

test("the same list is handed out until something changes", () => {
  const storage = memory();
  const kept = createKeptOutlines(() => storage);
  kept.keep("place", "T3", ring);
  assert.equal(kept.of("place"), kept.of("place"));
});

test("broken or full storage never throws and only the newest twenty stay", () => {
  const storage = memory();
  storage.setItem("parfocal.outline-drafts", "not json");
  const kept = createKeptOutlines(() => storage);
  assert.deepEqual(kept.of("place"), []);
  for (let index = 1; index <= 25; index += 1)
    kept.keep(
      "place",
      `T${index}`,
      ring,
      undefined,
      `2026-12-26T10:00:${String(index).padStart(2, "0")}Z`,
    );
  assert.equal(kept.of("place").length, 20);
  const full = createKeptOutlines(() => ({
    getItem: () => null,
    setItem: () => {
      throw new Error("quota");
    },
    removeItem: () => undefined,
  }));
  full.keep("place", "T1", ring);
});
