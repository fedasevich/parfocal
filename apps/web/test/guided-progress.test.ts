import assert from "node:assert/strict";
import { test } from "node:test";
import { dotStateWord } from "../src/screens/review/guided-progress.ts";

const _order = ["T5", "T4", "T3", "T2", "T1"];
const _answeredIn = (done: string[]) => (object: string) => done.includes(object);

test("a dot says its state in words as well", () => {
  assert.equal(dotStateWord("agree", false), "agree");
  assert.equal(dotStateWord("disagree", false), "disagree");
  assert.equal(dotStateWord("unsure", false), "not sure");
  assert.equal(dotStateWord(undefined, true), "skipped, still open");
  assert.equal(dotStateWord(undefined, false), "not answered yet");
});
