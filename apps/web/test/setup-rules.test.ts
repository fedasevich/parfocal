import assert from "node:assert/strict";
import { test } from "node:test";
import {
  firstDestination,
  logoMarkOf,
  needsOwnWorkspace,
  ownWorkspaceNameOf,
  personalValuesOf,
  recommendedFirst,
  shortcutPresetOf,
  specialtiesOf,
  wheelModeOf,
  workspaceMoveOf,
  workspaceOutcomeOf,
} from "../src/screens/onboarding/setup-rules.ts";

test("each role sets the home layout and the recommended first project", () => {
  assert.equal(personalValuesOf({ role: "res", viewer: "Parfocal" }).home_layout, "research");
  assert.equal(personalValuesOf({ role: "rev", viewer: "Parfocal" }).home_layout, "review");
  assert.equal(personalValuesOf({ role: "both", viewer: "Parfocal" }).home_layout, "both");
  assert.equal(recommendedFirst("res"), "create");
  assert.equal(recommendedFirst("rev"), "sample");
  assert.equal(recommendedFirst("both"), "sample");
});

test("the viewer you are used to picks the shortcut preset", () => {
  assert.equal(shortcutPresetOf("QuPath"), "qupath");
  assert.equal(shortcutPresetOf("Parfocal"), "default");
  assert.equal(shortcutPresetOf("Sectra"), "default");
  assert.equal(personalValuesOf({ role: "rev", viewer: "QuPath" }).shortcut_preset, "qupath");
});

test("a trackpad pans with the wheel and every other device zooms", () => {
  assert.equal(wheelModeOf("trackpad"), "pan");
  for (const device of ["mouse", "spacemouse", "gamepad", "pen", "keyboard"] as const) {
    assert.equal(wheelModeOf(device), "zoom");
  }
});

test("the workspace choice becomes a join, a request or a new workspace", () => {
  const base = { matchedId: "a", askedId: "b", name: "" } as const;
  assert.deepEqual(workspaceMoveOf({ ...base, picked: "a" }), { kind: "join", workspaceId: "a" });
  assert.deepEqual(workspaceMoveOf({ ...base, picked: "b" }), { kind: "ask", workspaceId: "b" });
  assert.deepEqual(workspaceMoveOf({ ...base, picked: "" }), { kind: "none" });
  assert.deepEqual(workspaceMoveOf({ ...base, picked: "new" }), { kind: "none" });
  assert.deepEqual(workspaceMoveOf({ ...base, picked: "new", name: " Brno lab " }), {
    kind: "create",
    name: "Brno lab",
  });
});

test("the done list names a workspace only when one was joined, asked for or created", () => {
  const join = { kind: "join", workspaceId: "a" } as const;
  const ask = { kind: "ask", workspaceId: "b" } as const;
  const create = { kind: "create", name: "Brno" } as const;
  assert.equal(workspaceOutcomeOf(join, JSON.stringify(join)), "joined");
  assert.equal(workspaceOutcomeOf(ask, JSON.stringify(ask)), "asked");
  assert.equal(workspaceOutcomeOf(create, JSON.stringify(create)), "new");
  assert.equal(workspaceOutcomeOf(join, ""), "none");
  assert.equal(workspaceOutcomeOf(join, JSON.stringify(ask)), "none");
  assert.equal(workspaceOutcomeOf({ kind: "none" }, ""), "none");
});

test("setup ends in the place of the chosen first project", () => {
  assert.equal(firstDestination("sample", "p-1"), "/projects/p-1");
  assert.equal(firstDestination("create"), "/projects/new");
  assert.equal(firstDestination("wait"), "/");
  assert.equal(firstDestination("sample"), "/");
});

test("setup keeps the picked specialties and the typed one once each", () => {
  assert.deepEqual(specialtiesOf(["Breast", "GI"], null), ["Breast", "GI"]);
  assert.deepEqual(specialtiesOf(["Breast"], " Neuropathology "), ["Breast", "Neuropathology"]);
  assert.deepEqual(specialtiesOf(["Breast"], "Breast"), ["Breast"]);
  assert.deepEqual(specialtiesOf([], "  "), []);
});

test("a new workspace logo is the first letters of its first two words", () => {
  assert.equal(logoMarkOf("brno nodes lab"), "BN");
  assert.equal(logoMarkOf("Sentinel"), "S");
  assert.equal(logoMarkOf("  "), "");
});

test("setup creates a workspace only for a person with none who starts a project", () => {
  assert.equal(needsOwnWorkspace({ workspaces: 0, first: "sample" }), true);
  assert.equal(needsOwnWorkspace({ workspaces: 0, first: "create" }), true);
  assert.equal(needsOwnWorkspace({ workspaces: 0, first: "wait" }), false);
  assert.equal(needsOwnWorkspace({ workspaces: 1, first: "sample" }), false);
  assert.equal(needsOwnWorkspace({ workspaces: undefined, first: "sample" }), false);
});

test("the workspace setup creates carries the person's name and fits the limit", () => {
  assert.equal(ownWorkspaceNameOf(" Jana Nováková "), "Jana Nováková's workspace");
  assert.equal(ownWorkspaceNameOf("  "), "My workspace");
  assert.equal(ownWorkspaceNameOf("a".repeat(200)).length, 120);
});
