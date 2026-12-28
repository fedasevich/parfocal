import assert from "node:assert/strict";
import { test } from "node:test";
import { everyPage } from "../src/annotations/every-page.ts";

const ids = (count: number, from = 0) => Array.from({ length: count }, (_, at) => `c${from + at}`);

const listOf = (items: () => string[], size = 10) => {
  const seen = { offsets: [] as number[], open: 0, most: 0 };
  const read = async (offset: number) => {
    seen.offsets.push(offset);
    seen.open += 1;
    seen.most = Math.max(seen.most, seen.open);
    await new Promise((resolve) => setTimeout(resolve, offset % 3));
    seen.open -= 1;
    const all = items();
    return { total: all.length, objects: all.slice(offset, offset + size) };
  };
  return { seen, read };
};

const key = (item: string) => item;

test("later pages load side by side, at most four at a time, in order", async () => {
  const { seen, read } = listOf(() => ids(95));
  const { objects } = await everyPage(read, key);
  assert.deepEqual(objects, ids(95));
  assert.equal(seen.most, 4);
  assert.equal(seen.offsets.length, 10);
});

test("one page or no cells asks once", async () => {
  for (const count of [0, 7, 10]) {
    const { seen, read } = listOf(() => ids(count));
    assert.equal((await everyPage(read, key)).objects.length, count);
    assert.equal(seen.offsets.length, 1);
  }
});

test("a cell added or removed while pages load reads the list again", async () => {
  for (const changed of [["new", ...ids(35)], ids(34, 1)]) {
    let reads = 0;
    const { read } = listOf(() => {
      reads += 1;
      return reads < 3 ? ids(35) : changed;
    });
    assert.deepEqual((await everyPage(read, key)).objects, changed);
  }
});

test("a cell swapped under the same total is never listed twice", async () => {
  let reads = 0;
  const { read } = listOf(() => {
    reads += 1;
    return reads < 2 ? ids(30) : ["new", ...ids(29)];
  });
  const { objects } = await everyPage(read, key);
  assert.deepEqual(objects, ["new", ...ids(29)]);
});

test("a list that never holds still fails rather than lose a cell", async () => {
  let count = 30;
  const { read } = listOf(() => {
    count += 1;
    return ids(count);
  });
  await assert.rejects(everyPage(read, key), /kept changing/);
});
