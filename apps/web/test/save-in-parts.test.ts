import assert from "node:assert/strict";
import { test } from "node:test";
import { saveInParts } from "../src/viewer/count/save-in-parts.ts";

type Mark = { cell: number; state: string | null };

function server(failsAt: number) {
  const kept = new Map<number, string | null>();
  let asked = 0;
  const save = (part: readonly Mark[]) => {
    asked += 1;
    if (asked === failsAt) return Promise.reject(new Error("offline"));
    const before = part.map(({ cell }) => ({ cell, state: kept.get(cell) ?? null }));
    for (const { cell, state } of part) kept.set(cell, state);
    return Promise.resolve(before);
  };
  return { kept, save };
}

const marks = [1, 2, 3, 4, 5].map((cell) => ({ cell, state: "positive" }));

test("a large change is saved in parts and answers what was there before", async () => {
  const { kept, save } = server(0);
  const before = await saveInParts(marks, 2, save);
  assert.deepEqual(
    before,
    marks.map(({ cell }) => ({ cell, state: null })),
  );
  assert.equal(kept.size, 5);
});

test("a part that fails puts the saved parts back", async () => {
  const { kept, save } = server(3);
  await assert.rejects(saveInParts(marks, 2, save), /offline/);
  assert.deepEqual([...kept.values()], [null, null, null, null]);
});
