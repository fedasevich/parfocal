import assert from "node:assert/strict";
import { test } from "node:test";
import {
  chosenAmong,
  otherSetOf,
  resultSetStates,
  setsOfTask,
  shownByDefault,
} from "../src/viewer/result-set-state.ts";

const set = (name: string, status: "importing" | "ready" | "failed") => ({
  name,
  model_version: "v1.0",
  status,
});

test("ready result sets need no notice", () => {
  assert.equal(resultSetStates([]), null);
  assert.equal(resultSetStates([set("CAMELYON", "ready")]), null);
});

test("importing and failed result sets are named for the viewer notice", () => {
  assert.deepEqual(
    resultSetStates([
      set("CAMELYON", "importing"),
      set("HoVer-Net", "failed"),
      set("StarDist", "ready"),
      { name: "Upload", model_version: null, status: "failed" },
    ]),
    { importing: ["CAMELYON v1.0"], failed: ["HoVer-Net v1.0", "Upload"] },
  );
});

test("a review task keeps only its own result set, so another run never shows as importing", () => {
  const sets = [
    { id: "task-set", ...set("PathoSAM + HoVer-NeXt", "ready") },
    { id: "other-run", ...set("HoVer-Net", "importing") },
  ];
  assert.deepEqual(setsOfTask(sets, "task-set"), [sets[0]]);
  assert.equal(resultSetStates(setsOfTask(sets, "task-set")), null);
  assert.equal(setsOfTask(sets, undefined), sets);
});

const kept = (id: string, status: "ready" | "importing", region_count: number) => ({
  id,
  status,
  region_count,
});

test("a link that chooses a result set shows only that one until a person toggles", () => {
  assert.equal(shownByDefault(undefined, "a"), true);
  assert.equal(shownByDefault("a", "a"), true);
  assert.equal(shownByDefault("a", "b"), false);
});

test("a chosen result set the slide does not have is ignored", () => {
  const sets = [{ id: "a" }, { id: "b" }];
  assert.equal(chosenAmong(sets, "b"), "b");
  assert.equal(chosenAmong(sets, "gone"), undefined);
  assert.equal(chosenAmong(sets, undefined), undefined);
});

test("compare picks another ready result set, preferring one with regions, else leaves the pane bare", () => {
  const sets = [kept("a", "ready", 0), kept("b", "ready", 0), kept("c", "ready", 3)];
  assert.equal(otherSetOf(sets, "a"), "c");
  assert.equal(otherSetOf(sets, "c"), "a");
  assert.equal(otherSetOf([kept("a", "ready", 1)], "a"), undefined);
  assert.equal(otherSetOf([kept("a", "ready", 1), kept("b", "importing", 2)], "a"), undefined);
});
