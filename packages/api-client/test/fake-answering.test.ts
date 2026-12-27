import assert from "node:assert/strict";
import { test } from "node:test";
import { fakeAnswers, untilAnswering } from "../src/fake/answering.ts";

function place(answersFrom: number, kept = new Map<string, string>()) {
  let asked = 0;
  let reloads = 0;
  return {
    kept,
    reloads: () => reloads,
    ask: () => {
      asked += 1;
      return Promise.resolve(asked >= answersFrom);
    },
    pause: () => Promise.resolve(),
    storage: {
      getItem: (key: string) => kept.get(key) ?? null,
      setItem: (key: string, value: string) => void kept.set(key, value),
      removeItem: (key: string) => void kept.delete(key),
    },
    reload: () => {
      reloads += 1;
    },
  };
}

test("the page waits until the fake API answers", async () => {
  const late = place(5);
  assert.equal(await untilAnswering(late), "answers");
  assert.equal(late.reloads(), 0);
});

test("a fake API that stays silent reloads the page once and not again", async () => {
  const first = place(Number.POSITIVE_INFINITY);
  assert.equal(await untilAnswering(first), "reloads");
  const second = place(Number.POSITIVE_INFINITY, first.kept);
  assert.equal(await untilAnswering(second), "silent");
  assert.equal(second.reloads(), 0);
  assert.equal(await untilAnswering(place(1, first.kept)), "answers");
  assert.equal(first.kept.size, 0);
});

test("a page of another server does not count as an answer", async () => {
  assert.equal(await fakeAnswers(() => Promise.resolve(new Response("<html></html>"))), false);
  assert.equal(await fakeAnswers(() => Promise.reject(new Error("refused"))), false);
});
