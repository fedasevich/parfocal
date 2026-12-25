import assert from "node:assert/strict";
import { test } from "node:test";
import { ApiError } from "@parfocal/api-client";
import { cameraFromSearch, cameraToSearch } from "../src/screens/review/camera-search.ts";
import {
  canShowLock,
  createActivityThrottle,
  idleCheckDue,
  idleWarningDue,
  isSessionLocked,
  locksAt,
  needsSecondFactor,
  reauthUrl,
  sessionGate,
} from "../src/session/lock-rules.ts";

const locked = new ApiError("unauthenticated", 401, {
  type: "about:blank",
  title: "Your session is locked. Sign in again to continue",
  status: 401,
  code: "session-locked",
});

test("only a 401 with the session-locked code locks the screen", () => {
  assert.equal(isSessionLocked(locked), true);
  assert.equal(isSessionLocked(new ApiError("unauthenticated", 401)), false);
  assert.equal(
    isSessionLocked(
      new ApiError("forbidden", 403, { ...locked.problem, status: 403 } as ApiError["problem"]),
    ),
    false,
  );
  assert.equal(isSessionLocked(new Error("session-locked")), false);
});

test("only a 403 with the second-factor-required code asks for a second factor", () => {
  const refused = new ApiError("forbidden", 403, {
    type: "about:blank",
    title: "This workspace asks for a second factor",
    status: 403,
    code: "second-factor-required",
  });
  assert.equal(needsSecondFactor(refused), true);
  assert.equal(needsSecondFactor(new ApiError("forbidden", 403)), false);
  assert.equal(needsSecondFactor(locked), false);
  assert.equal(isSessionLocked(refused), false);
});

test("activity is sent at most once a minute", () => {
  const throttle = createActivityThrottle();
  const sent = [0, 1_000, 59_999, 60_000, 61_000, 130_000].filter((at) => throttle.shouldSend(at));
  assert.deepEqual(sent, [0, 60_000, 130_000]);
});

test("the idle check asks the API once the idle time has passed", () => {
  assert.equal(idleCheckDue(0, 14 * 60_000, 15), false);
  assert.equal(idleCheckDue(0, 15 * 60_000, 15), true);
});

test("the warning comes two minutes before the idle lock, or halfway for a short lock", () => {
  assert.equal(idleWarningDue(0, 12 * 60_000, 15), false);
  assert.equal(idleWarningDue(0, 13 * 60_000, 15), true);
  assert.equal(idleWarningDue(0, 1.4 * 60_000, 3), false);
  assert.equal(idleWarningDue(0, 1.5 * 60_000, 3), true);
});

test("unlocking signs in again and returns to the same path and query", () => {
  const url = new URL(reauthUrl("/projects/p7/slides/s1?x=0.25&y=0.5&z=1.2"), "https://x.test");
  assert.equal(url.pathname, "/api/auth/login");
  assert.equal(url.searchParams.get("reauth"), "true");
  assert.equal(url.searchParams.get("return_to"), "/projects/p7/slides/s1?x=0.25&y=0.5&z=1.2");
  assert.equal(url.searchParams.get("login_hint"), null);
});

test("sign-in, sign-up and invite pages never lock", () => {
  assert.equal(locksAt("/sign-in"), false);
  assert.equal(locksAt("/invite"), false);
  assert.equal(locksAt("/shared-reports/abc"), false);
  assert.equal(locksAt("/study/join"), false);
  assert.equal(locksAt("/study"), true);
  assert.equal(locksAt("/projects/p7/slides/s1"), true);
  assert.equal(locksAt("/sign-inside"), true);
});

test("the camera survives a trip through the search keys", () => {
  const camera = { x: 700, y: 962, scale: 2.5 };
  const search = cameraToSearch("overview", camera);
  assert.deepEqual(search, { x: 0.5, y: 0.5, z: 2.5 });
  assert.deepEqual(cameraFromSearch("overview", search), camera);
  assert.deepEqual(cameraToSearch("hpf", { x: 400, y: 250, scale: 3.5 }), {
    x: 0.25,
    y: 0.25,
    z: 3.5,
  });
  assert.equal(cameraFromSearch("overview", { x: 0.5, y: 0.5 }), null);
  assert.deepEqual(cameraToSearch("overview", { x: -10, y: 5000, scale: 80 }), {
    x: 0,
    y: 1,
    z: 20,
  });
});

const signedOut = new ApiError("unauthenticated", 401);

test("no screen opens on a guarded page until the API says who is signed in", () => {
  const waiting = { guarded: true, known: false, settled: false, error: null };
  assert.equal(sessionGate(waiting), "wait");
  assert.equal(sessionGate({ ...waiting, known: true, settled: true }), "open");
  assert.equal(sessionGate({ ...waiting, guarded: false }), "open");
});

test("a 401 before anyone is known goes to sign-in, locked or not", () => {
  const failed = { guarded: true, known: false, settled: true };
  assert.equal(sessionGate({ ...failed, error: signedOut }), "sign-in");
  assert.equal(sessionGate({ ...failed, error: locked }), "sign-in");
});

test("an unreachable API before anyone is known says so and never goes to sign-in", () => {
  const failed = { guarded: true, known: false, settled: true };
  assert.equal(sessionGate({ ...failed, error: new ApiError("server", 500) }), "failed");
  assert.equal(sessionGate({ ...failed, error: new ApiError("network", 0) }), "failed");
  assert.equal(
    sessionGate({ ...failed, settled: false, error: null, failedBefore: true }),
    "failed",
  );
});

test("a known person stays in the app when a later call is refused", () => {
  assert.equal(sessionGate({ guarded: true, known: true, settled: true, error: locked }), "open");
});

test("the lock card shows only for a person with a name", () => {
  assert.equal(canShowLock(undefined), false);
  assert.equal(canShowLock({ display_name: "" }), false);
  assert.equal(canShowLock({ display_name: "  " }), false);
  assert.equal(canShowLock({ display_name: "Dana Novak" }), true);
});
