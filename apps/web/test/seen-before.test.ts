import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";
import { ApiError } from "@parfocal/api-client";
import { forgetSignedOut, rememberAnswer, seenBefore } from "../src/session/seen-before.ts";

const overview = "/api/projects/602d5961-0879-4b08-8571-e9c6faacad5f/overview";
const refused = (kind: ApiError["kind"]) => new ApiError(kind, 0);
const me = (user_id: string) => ({ data: { user_id } });

beforeEach(() => {
  const kept = new Map<string, string>();
  Object.assign(globalThis, {
    localStorage: {
      getItem: (key: string) => kept.get(key) ?? null,
      setItem: (key: string, value: string) => kept.set(key, value),
    },
  });
});

afterEach(() => {
  Reflect.deleteProperty(globalThis, "localStorage");
});

test("an answered overview is remembered for the person who got it", () => {
  rememberAnswer(overview, {});
  assert.deepEqual(seenBefore(), [""]);
  rememberAnswer("/api/me", me("a"));
  rememberAnswer(overview, {});
  rememberAnswer("/api/me", me("a"));
  assert.deepEqual(seenBefore(), ["a", overview]);
});

test("another person on the same device starts with nothing", () => {
  rememberAnswer("/api/me", me("a"));
  rememberAnswer(overview, {});
  rememberAnswer("/api/me", me("b"));
  assert.deepEqual(seenBefore(), ["b"]);
});

test("a signed-out visit forgets everything, another refusal nothing", () => {
  rememberAnswer("/api/me", me("a"));
  rememberAnswer(overview, {});
  forgetSignedOut(overview, refused("forbidden"));
  forgetSignedOut("/api/me", refused("network"));
  assert.deepEqual(seenBefore(), ["a", overview]);
  forgetSignedOut("/api/me", refused("unauthenticated"));
  assert.deepEqual(seenBefore(), [""]);
});
