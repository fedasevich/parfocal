import assert from "node:assert/strict";
import { test } from "node:test";
import { readEarly, takeEarly } from "../src/annotations/early-reads.ts";

function answers(...values: (string | Error)[]) {
  const asked = { times: 0 };
  const read = (): Promise<string> => {
    const value = values[asked.times] ?? "too many";
    asked.times += 1;
    return value instanceof Error ? Promise.reject(value) : Promise.resolve(value);
  };
  return Object.assign(read, { asked });
}

test("an answer asked for early is used once and then read again", async () => {
  const read = answers("early", "fresh");
  readEarly("once", read, 1_000, 1_000);
  assert.equal(await takeEarly("once", read, 1_300), "early");
  assert.equal(await takeEarly("once", read, 1_400), "fresh");
  assert.equal(read.asked.times, 2);
});

test("two early asks of one opening send one request", () => {
  const read = answers("early");
  readEarly("joined", read, 1_000, 1_000);
  readEarly("joined", read, 1_200, 1_500);
  assert.equal(read.asked.times, 1);
});

test("an early ask that comes after the viewer has read leaves nothing behind", async () => {
  const read = answers("own", "after drawing");
  assert.equal(await takeEarly("late", read, 1_200), "own");
  readEarly("late", read, 1_000, 1_400);
  assert.equal(read.asked.times, 1);
  assert.equal(await takeEarly("late", read, 6_000), "after drawing");
});

test("a second opening never gets the unused answer of the first one", async () => {
  const read = answers("before drawing", "after drawing");
  readEarly("again", read, 1_000, 1_000);
  readEarly("again", read, 6_000, 6_000);
  assert.equal(await takeEarly("again", read, 6_300), "after drawing");
});

test("an old or failed early answer is read again", async () => {
  const old = answers("old", "fresh");
  readEarly("old", old, 1_000, 1_000);
  assert.equal(await takeEarly("old", old, 12_000), "fresh");
  const failing = answers(new Error("offline"), "fresh");
  readEarly("failed", failing, 1_000, 1_000);
  assert.equal(await takeEarly("failed", failing, 1_300), "fresh");
});
