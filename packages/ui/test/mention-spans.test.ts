import assert from "node:assert/strict";
import { test } from "node:test";
import { mentionSpans } from "../src/lib/mention-spans.ts";

const names = ["Dan", "Daniel Hruška", "Lenka Malá"];

test("a member's @name is a mention and the text around it is plain", () => {
  assert.deepEqual(mentionSpans("Ask @Daniel Hruška about it", names), [
    { text: "Ask ", mention: false },
    { text: "@Daniel Hruška", mention: true },
    { text: " about it", mention: false },
  ]);
});

test("the longest name wins and a name inside a longer word is not a mention", () => {
  assert.deepEqual(mentionSpans("@Danny and @Dan.", names), [
    { text: "@Danny and ", mention: false },
    { text: "@Dan", mention: true },
    { text: ".", mention: false },
  ]);
  assert.deepEqual(mentionSpans("@Lenka Maláová", names), [
    { text: "@Lenka Maláová", mention: false },
  ]);
});

test("a half typed name, no names and empty text give no mention", () => {
  assert.deepEqual(mentionSpans("@Dani", ["Daniel Hruška"]), [{ text: "@Dani", mention: false }]);
  assert.deepEqual(mentionSpans("@Dan", []), [{ text: "@Dan", mention: false }]);
  assert.deepEqual(mentionSpans("", names), []);
});

test("names with regex characters and blank names are safe", () => {
  assert.deepEqual(mentionSpans("cc @A.B (lab)", ["A.B (lab)", " "]), [
    { text: "cc ", mention: false },
    { text: "@A.B (lab)", mention: true },
  ]);
});
