import assert from "node:assert/strict";
import { test } from "node:test";
import {
  readySetsOf,
  setChoiceOf,
  setChoiceValue,
  setGroupsFor,
  setOnPane,
} from "../src/viewer/pane-sets.ts";

const ids = { left: "a1", right: "a2", bottomLeft: "a3", bottomRight: "a1" };

test("a set choice survives the trip through the select value", () => {
  for (const choice of [
    { slideId: "a1", setId: "s1" },
    { slideId: "a1", setId: undefined },
  ]) {
    assert.deepEqual(setChoiceOf(setChoiceValue(choice)), choice);
  }
  assert.equal(setChoiceOf("a1|empty"), null);
  assert.equal(setChoiceOf("a1"), null);
  assert.equal(setChoiceOf("a1|s1|x"), null);
});

test("a pane offers its own slide's sets first and the left slide's sets after", () => {
  assert.deepEqual(setGroupsFor("left", ids), ["a1"]);
  assert.deepEqual(setGroupsFor("right", ids), ["a2", "a1"]);
  assert.deepEqual(setGroupsFor("bottomRight", ids), ["a1"]);
  assert.deepEqual(setGroupsFor("right", { ...ids, right: undefined }), []);
});

test("left and right sets come from the address and bottom sets only while their slide stays", () => {
  const url = { setId: "s1", withSetId: "s2" };
  const bottoms = {
    bottomLeft: { slideId: "a3", setId: "s3" },
    bottomRight: { slideId: "a9", setId: "s4" },
  };
  assert.equal(setOnPane("left", ids, url, bottoms), "s1");
  assert.equal(setOnPane("right", ids, url, bottoms), "s2");
  assert.equal(setOnPane("bottomLeft", ids, url, bottoms), "s3");
  assert.equal(setOnPane("bottomRight", ids, url, bottoms), undefined);
});

test("only ready sets are offered", () => {
  const sets = [
    { id: "a", status: "ready" },
    { id: "b", status: "importing" },
    { id: "c", status: "failed" },
  ];
  assert.deepEqual(
    readySetsOf(sets).map((set) => set.id),
    ["a"],
  );
});
