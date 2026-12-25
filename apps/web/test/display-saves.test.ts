import assert from "node:assert/strict";
import { test } from "node:test";
import { shownSetsOf, withShownSet } from "../src/screens/review/display-model.ts";
import { createLatestQueue, saveThenChoose } from "../src/screens/review/display-saves.ts";

const deferred = <T>() => {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
};

test("Save as removes the preset it just made when the second save fails", async () => {
  const removed: string[] = [];
  await assert.rejects(
    saveThenChoose({
      save: () => Promise.resolve({ id: "preset-1" }),
      choose: () => Promise.reject(new Error("network")),
      discard: (saved) => {
        removed.push(saved.id);
        return Promise.resolve();
      },
    }),
    /network/,
  );
  assert.deepEqual(removed, ["preset-1"]);
});

test("Save as keeps the preset when the second save works", async () => {
  const removed: string[] = [];
  const saved = await saveThenChoose({
    save: () => Promise.resolve({ id: "preset-2" }),
    choose: () => Promise.resolve(),
    discard: (made) => {
      removed.push(made.id);
      return Promise.resolve();
    },
  });
  assert.equal(saved.id, "preset-2");
  assert.deepEqual(removed, []);
});

test("Save as still reports the failure when removing the orphan fails too", async () => {
  await assert.rejects(
    saveThenChoose({
      save: () => Promise.resolve({ id: "preset-3" }),
      choose: () => Promise.reject(new Error("first")),
      discard: () => Promise.reject(new Error("second")),
    }),
    /first/,
  );
});

test("rapid presses are sent one after the other and the last one is what is applied", async () => {
  const queue = createLatestQueue();
  const sent: string[] = [];
  const applied: string[] = [];
  const first = deferred<string>();
  const second = deferred<string>();
  const one = queue.run(
    () => {
      sent.push("first");
      return first.promise;
    },
    (result) => applied.push(result),
    () => undefined,
  );
  const two = queue.run(
    () => {
      sent.push("second");
      return second.promise;
    },
    (result) => applied.push(result),
    () => undefined,
  );
  await Promise.resolve();
  assert.deepEqual(sent, ["first"]);
  assert.equal(queue.idle(), false);
  first.resolve("one");
  await one;
  assert.deepEqual(sent, ["first", "second"]);
  second.resolve("two");
  await two;
  assert.deepEqual(applied, ["two"]);
  assert.equal(queue.idle(), true);
});

test("a failed press recovers and does not block the next one", async () => {
  const queue = createLatestQueue();
  const events: string[] = [];
  await queue.run(
    () => Promise.reject(new Error("down")),
    () => events.push("applied"),
    () => events.push("recovered"),
  );
  await queue.run(
    () => Promise.resolve("ok"),
    () => events.push("applied"),
    () => events.push("recovered"),
  );
  assert.deepEqual(events, ["recovered", "applied"]);
  assert.equal(queue.idle(), true);
});

test("the other sets choice reads back and changes one set at a time", () => {
  assert.deepEqual(shownSetsOf(undefined), { reviewed: true });
  const added = withShownSet(undefined, "set-b", true);
  assert.deepEqual(added, { reviewed_layer: true, result_set_ids: ["set-b"] });
  assert.deepEqual(shownSetsOf({ other_sets: added }), { reviewed: true, "set-b": true });
  const hidden = withShownSet(withShownSet(added, "reviewed", false), "set-b", false);
  assert.deepEqual(hidden, { reviewed_layer: false, result_set_ids: [] });
});
