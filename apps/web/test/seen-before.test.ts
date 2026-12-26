import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";
import { rememberAnswer, rememberRefusal, seenBefore } from "../src/session/seen-before.ts";

const overview = "/api/projects/602d5961-0879-4b08-8571-e9c6faacad5f/overview";
const me = (user_id: string) => ({ data: { user_id } });

beforeEach(() => {
  const kept = new Map<string, string>();
  Object.assign(globalThis, {
    window: {
      localStorage: {
        getItem: (key: string) => kept.get(key) ?? null,
        setItem: (key: string, value: string) => kept.set(key, value),
        removeItem: (key: string) => kept.delete(key),
      },
    },
  });
});

afterEach(() => {
  Reflect.deleteProperty(globalThis, "window");
});

test("an answered overview is remembered for the person who got it", () => {
  rememberAnswer(overview, {});
  assert.deepEqual(seenBefore().pages, []);
  rememberAnswer("/api/me", me("a"));
  rememberAnswer(overview, {});
  rememberAnswer("/api/me", me("a"));
  assert.deepEqual(seenBefore(), { person: "a", pages: [overview] });
});

test("another person on the same device starts with nothing", () => {
  rememberAnswer("/api/me", me("a"));
  rememberAnswer(overview, {});
  rememberAnswer("/api/me", me("b"));
  assert.deepEqual(seenBefore(), { person: "b", pages: [] });
});

test("a refused page and a signed-out visit are forgotten", () => {
  rememberAnswer("/api/me", me("a"));
  rememberAnswer(overview, {});
  rememberRefusal(overview, "forbidden");
  assert.deepEqual(seenBefore(), { person: "a", pages: [] });
  rememberRefusal("/api/me", "unauthenticated");
  assert.equal(seenBefore().person, "");
});
