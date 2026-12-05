import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { moveFolderTo, stepFolderOrder } from "../src/screens/project/folder-order-model.ts";

describe("folder-order-model", () => {
  it("moves a folder to another folder's position", () => {
    assert.deepEqual(moveFolderTo(["a", "b", "c"], "a", "c"), ["b", "c", "a"]);
    assert.deepEqual(moveFolderTo(["a", "b", "c"], "c", "a"), ["c", "a", "b"]);
    assert.equal(moveFolderTo(["a", "b", "c"], "b", "b"), null);
    assert.equal(moveFolderTo(["a", "b", "c"], "x", "a"), null);
  });

  it("steps a folder up or down by one place", () => {
    assert.deepEqual(stepFolderOrder(["a", "b", "c"], "b", -1), ["b", "a", "c"]);
    assert.deepEqual(stepFolderOrder(["a", "b", "c"], "b", 1), ["a", "c", "b"]);
    assert.equal(stepFolderOrder(["a", "b", "c"], "a", -1), null);
    assert.equal(stepFolderOrder(["a", "b", "c"], "c", 1), null);
  });
});
