import assert from "node:assert/strict";
import { test } from "node:test";
import { expiryWhen, timeOf } from "../src/study/remote-progress-time.ts";

const now = new Date(2026, 10, 28, 17, 30);
const at = (month: number, day: number, hour: number, minute: number) =>
  new Date(2026, month, day, hour, minute).toISOString();

test("a link ending today shows only the time", () => {
  const iso = at(10, 28, 23, 5);
  assert.deepEqual(expiryWhen(iso, now), { day: "today", time: timeOf(iso) });
});

test("a link ending the next day says tomorrow", () => {
  const iso = at(10, 29, 17, 29);
  assert.deepEqual(expiryWhen(iso, now), { day: "tomorrow", time: timeOf(iso) });
});

test("a link ending later shows a date and the time", () => {
  const iso = at(11, 2, 9, 0);
  const when = expiryWhen(iso, now);
  assert.equal(when.day, "later");
  assert.ok("dateTime" in when && when.dateTime.includes(timeOf(iso)));
});
