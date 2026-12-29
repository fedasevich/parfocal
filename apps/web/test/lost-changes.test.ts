import assert from "node:assert/strict";
import { test } from "node:test";
import { createSaveQueue, type Outcome, type Remote } from "../src/annotations/save-queue.ts";
import { tellAfterLeaving, warnWhileUnsaved } from "../src/annotations/unsaved-warning.ts";
import type { DeviceStorage } from "../src/shell/device-settings.ts";
import { initialState } from "../src/study/study-model.ts";
import {
  readStudy,
  readStudyRaw,
  studyFitsDevice,
  writeStudy,
} from "../src/study/study-storage.ts";

const theirs = { version: 4, deleted: false, geometry: {}, classId: null, changedBy: null };

function queueThatAnswers(outcome: Outcome<{ version: number }>) {
  let answer: () => void = () => undefined;
  const queue = createSaveQueue<string>(
    {
      create: () => Promise.resolve({ kind: "retry" }),
      update: () =>
        new Promise((resolve) => {
          answer = () => resolve(outcome);
        }),
      remove: () => Promise.resolve({ kind: "retry" }),
    },
    { batchMs: 0 },
  );
  const remote: Remote = { id: "shape-1", version: 1 };
  queue.enqueueUpdate(remote, "mine");
  queue.flushNow();
  return { queue, answer: () => answer() };
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 5));

for (const [name, outcome, told] of [
  ["a change refused after leaving is told once", { kind: "rejected" }, 1],
  [
    "a change that lost to someone else after leaving is told once",
    { kind: "conflict", theirs },
    1,
  ],
  ["a change saved after leaving says nothing", { kind: "done", value: { version: 2 } }, 0],
] as const) {
  test(name, async () => {
    const { queue, answer } = queueThatAnswers(outcome);
    let times = 0;
    const leave = tellAfterLeaving(queue, () => {
      times += 1;
    });
    leave();
    await settle();
    assert.equal(times, 0);
    answer();
    await settle();
    assert.equal(times, told);
  });
}

test("leaving with a conflict nobody settled is told, and closing the page warns", async () => {
  const { queue, answer } = queueThatAnswers({ kind: "conflict", theirs });
  const page = new EventTarget();
  const closing = () => {
    const event = new Event("beforeunload", { cancelable: true });
    page.dispatchEvent(event);
    return event.defaultPrevented;
  };
  const stop = warnWhileUnsaved(queue, page);
  answer();
  await settle();
  assert.equal(queue.status().waiting, 0);
  assert.equal(closing(), true);
  let times = 0;
  tellAfterLeaving(queue, () => {
    times += 1;
  })();
  stop();
  assert.equal(times, 1);
  assert.equal(closing(), false);
});

test("a full device keeps the last study answers and the new ones stay readable", () => {
  const items = new Map<string, string>();
  let full = false;
  const storage: DeviceStorage = {
    getItem: (key) => items.get(key) ?? null,
    setItem: (key, value) => {
      if (full) throw new DOMException("full", "QuotaExceededError");
      items.set(key, value);
    },
    removeItem: (key) => void items.delete(key),
  };
  const first = initialState();
  writeStudy(first, storage);
  const kept = items.get("parfocal.study");
  full = true;
  const next = { ...first, rounds: [...first.rounds, { number: 2, tasks: [] }] };
  writeStudy(next, storage);
  assert.equal(items.get("parfocal.study"), kept);
  assert.equal(readStudyRaw(storage), JSON.stringify(next));
  assert.equal(studyFitsDevice(storage), false);
  full = false;
  writeStudy(readStudy(storage), storage);
  assert.equal(studyFitsDevice(storage), true);
});
