import assert from "node:assert/strict";
import { test } from "node:test";
import { findResult, type ResultObject } from "../../src/annotations/result-objects.ts";

const ring = [0, 0, 1, 0, 1, 1];

test("finding many commented objects reads the list once", () => {
  let reads = 0;
  const list = Array.from({ length: 5000 }, (_, index) => ({
    get id() {
      reads += 1;
      return `C${index}`;
    },
    ring,
  }));
  for (let turn = 0; turn < 40; turn += 1) {
    assert.equal(findResult(list, `C${turn}`), list[turn]);
  }
  assert.ok(reads <= 5000, `${reads} reads`);
});

test("an object is found by either spelling, in its own set first", () => {
  const list: ResultObject[] = [
    { id: "T4·C1", ring, set: "a" },
    { id: "T4·C1", ring, set: "b" },
    { id: "T5", ring },
  ];
  assert.equal(findResult(list, "t4.c1"), list[0]);
  assert.equal(findResult(list, "T4.C1", "b"), list[1]);
  assert.equal(findResult(list, "T4.C1", "c"), undefined);
  assert.equal(findResult(list, "T5", "c"), list[2]);
  assert.equal(findResult(list, "T6"), undefined);
});
