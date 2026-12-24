import assert from "node:assert/strict";
import { test } from "node:test";
import { decisionGlyph } from "../src/lib/decision-glyph.ts";

test("the badges carry a different glyph for each decision", () => {
  assert.deepEqual(decisionGlyph, { agree: "check", disagree: "cross", unsure: "question" });
});
