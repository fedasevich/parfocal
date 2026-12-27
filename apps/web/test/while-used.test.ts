import assert from "node:assert/strict";
import { test } from "node:test";
import { hiddenRestMs, untouchedRestMs, whileUsed } from "../src/presence/while-used.ts";

function room() {
  const calls: string[] = [];
  let now = 0;
  let timers = 0;
  let due: { run: () => void; ms: number } | null = null;
  const page = new EventTarget() as EventTarget & { document: EventTarget };
  const shown = Object.assign(new EventTarget(), { visibilityState: "visible" });
  Object.assign(page, { document: shown });
  const use = whileUsed(
    { start: () => calls.push("start"), stop: () => calls.push("stop") },
    page as unknown as Window,
    {
      now: () => now,
      set: (run, ms) => {
        timers += 1;
        due = { run, ms };
        return due;
      },
      clear: () => {
        due = null;
      },
    },
  );
  const turn = (state: string) => {
    shown.visibilityState = state;
    shown.dispatchEvent(new Event("visibilitychange"));
  };
  const waiting = () => due?.ms ?? null;
  const pass = () => due?.run();
  const later = (ms: number) => {
    now += ms;
  };
  return { calls, page, use, turn, waiting, pass, later, timers: () => timers };
}

test("an untouched window lets the live connection rest and the first move brings it back", () => {
  const { calls, page, waiting, pass } = room();
  assert.deepEqual(calls, ["start"]);
  assert.equal(waiting(), untouchedRestMs);
  page.dispatchEvent(new Event("pointermove"));
  assert.deepEqual(calls, ["start"]);
  pass();
  assert.deepEqual(calls, ["start", "stop"]);
  page.dispatchEvent(new Event("pointermove"));
  assert.deepEqual(calls, ["start", "stop", "start"]);
});

test("a hidden window rests sooner, stays at rest and comes back when it is shown", () => {
  const { calls, use, turn, waiting, pass } = room();
  turn("hidden");
  assert.equal(waiting(), hiddenRestMs);
  use.touch();
  assert.equal(waiting(), hiddenRestMs);
  pass();
  use.touch();
  assert.deepEqual(calls, ["start", "stop"]);
  turn("visible");
  assert.deepEqual(calls, ["start", "stop", "start"]);
});

test("many moves in a moment set one timer and a later move sets it again", () => {
  const { page, later, timers } = room();
  for (let move = 0; move < 50; move += 1) page.dispatchEvent(new Event("pointermove"));
  assert.equal(timers(), 1);
  later(10_000);
  page.dispatchEvent(new Event("pointermove"));
  assert.equal(timers(), 2);
});

test("a window that was closed for good never comes back", () => {
  const { calls, page, use, waiting } = room();
  use.end();
  page.dispatchEvent(new Event("pointermove"));
  assert.deepEqual(calls, ["start", "stop"]);
  assert.equal(waiting(), null);
});
