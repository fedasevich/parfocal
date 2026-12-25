import assert from "node:assert/strict";
import { test } from "node:test";
import { keepParkedViewForUnlock, parkView, takeParkedView } from "../src/session/parked-view.ts";

const kept = new Map<string, string>();
Object.assign(globalThis, {
  window: {
    sessionStorage: {
      getItem: (key: string) => kept.get(key) ?? null,
      setItem: (key: string, value: string) => kept.set(key, value),
      removeItem: (key: string) => kept.delete(key),
    },
  },
});

const view = { x: 10, y: 20, zoom: 3 };

test("a view comes back once after a lock, only on its own slide", () => {
  parkView("a", view);
  keepParkedViewForUnlock();
  assert.deepEqual(takeParkedView("a"), view);
  assert.equal(takeParkedView("a"), null);
  parkView("a", view);
  keepParkedViewForUnlock();
  assert.equal(takeParkedView("b"), null);
});

test("a slide that was left without a lock opens as new", () => {
  parkView("a", view);
  assert.equal(takeParkedView("a"), null);
});
