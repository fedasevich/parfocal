import assert from "node:assert/strict";
import { test } from "node:test";
import {
  canDrop,
  dragReason,
  folderIdOfTarget,
  moveErrors,
  moveTitle,
  outsideTarget,
  reasonMin,
  targetChoices,
  undoReason,
} from "../src/screens/project/slide-move-model.ts";

test("a slide drops only on a place it is not in, slides outside a folder included", () => {
  assert.equal(canDrop("a", "b"), true);
  assert.equal(canDrop("a", null), true);
  assert.equal(canDrop(null, "a"), true);
  assert.equal(canDrop("a", "a"), false);
  assert.equal(canDrop(null, null), false);
});

test("the outside target moves a slide out of its folder", () => {
  assert.equal(folderIdOfTarget(outsideTarget), null);
  assert.equal(folderIdOfTarget("b"), "b");
});

test("a drag and its undo give the audit log a reason long enough", () => {
  for (const reason of [dragReason("S1"), dragReason(null), undoReason("S1"), undoReason(null)]) {
    assert.equal(moveErrors("b", reason).length, 0);
    assert.ok(reason.length >= reasonMin);
  }
  assert.match(dragReason("S26-1"), /S26-1/);
  assert.match(undoReason(null), /outside any folder/);
});

test("a slide outside a folder is filed and a filed slide is moved", () => {
  assert.equal(moveTitle(false), "File into a folder");
  assert.equal(moveTitle(true), "Move to another folder");
});

test("the folder a slide sits in is not offered", () => {
  const folders = [
    { id: "a", name: "S1" },
    { id: "b", name: "S2" },
  ];
  assert.deepEqual(targetChoices(folders, "a"), [{ id: "b", name: "S2" }]);
  assert.equal(targetChoices(folders, null).length, 2);
});

test("a move needs a folder and a reason of ten to five hundred characters", () => {
  assert.equal(moveErrors("b", "Filed by mistake").length, 0);
  assert.equal(moveErrors("", "Filed by mistake").length, 1);
  assert.equal(moveErrors("b", " short ").length, 1);
  assert.equal(moveErrors("b", "x".repeat(501)).length, 1);
});
