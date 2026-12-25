import assert from "node:assert/strict";
import { test } from "node:test";
import { connectionDropped, loadThroughDrops } from "../src/shell/stale-chunks.ts";

test("a connection counts as dropped while it is away and for ten seconds after it returns", () => {
  assert.equal(connectionDropped(false, Number.NEGATIVE_INFINITY, 0), true);
  assert.equal(connectionDropped(true, 5_000, 14_000), true);
  assert.equal(connectionDropped(true, 5_000, 15_000), false);
  assert.equal(connectionDropped(true, Number.NEGATIVE_INFINITY, 0), false);
});

test("a part that failed while the connection was away is asked for again", async () => {
  let asked = 0;
  const loaded = await loadThroughDrops(
    () => {
      asked += 1;
      return asked < 3 ? Promise.reject(new Error("no connection")) : Promise.resolve("part");
    },
    () => true,
    () => Promise.resolve(),
  );
  assert.equal(loaded, "part");
  assert.equal(asked, 3);
});

test("a part that is gone from the server fails at once", async () => {
  let asked = 0;
  await assert.rejects(
    loadThroughDrops(
      () => {
        asked += 1;
        return Promise.reject(new Error("gone"));
      },
      () => false,
      () => Promise.resolve(),
    ),
    /gone/,
  );
  assert.equal(asked, 1);
});
