import assert from "node:assert/strict";
import { test } from "node:test";
import {
  type AiEntry,
  emptyAiHistory,
  recordAi,
  redoAi,
  redoOrderAi,
  undoAi,
  undoOrderAi,
} from "../../src/annotations/ai-edit.ts";
import { createDocument } from "../../src/annotations/document.ts";
import { redoesAiFirst, undoesAiFirst } from "../../src/annotations/edit-order.ts";
import {
  createHistory,
  record,
  redo,
  redoOrder,
  undo,
  undoOrder,
} from "../../src/annotations/history.ts";

test("undo and redo follow the order of drawn edits and edits of AI objects", () => {
  const entry = (label: string): AiEntry => ({ label, before: [], after: [] });
  let drawn = createHistory();
  let ai = emptyAiHistory;
  const draw = (label: string) => {
    drawn = record(drawn, createDocument(), createDocument(), label).history;
  };
  draw("drawn 1");
  ai = recordAi(ai, entry("ai 1"));
  draw("drawn 2");
  ai = recordAi(ai, entry("ai 2"));
  draw("drawn 3");

  const taken: string[] = [];
  for (let press = 0; press < 5; press += 1) {
    const aiStep = undoesAiFirst(undoOrderAi(ai), undoOrder(drawn)) ? undoAi(ai) : null;
    const drawnStep = aiStep === null ? undo(drawn) : null;
    if (aiStep !== null) ai = aiStep.history;
    if (drawnStep !== null) drawn = drawnStep.history;
    taken.push(aiStep?.entry.label ?? drawnStep?.label ?? "nothing");
  }
  assert.deepEqual(taken, ["drawn 3", "ai 2", "drawn 2", "ai 1", "drawn 1"]);

  const back: string[] = [];
  for (let press = 0; press < 5; press += 1) {
    const aiStep = redoesAiFirst(redoOrderAi(ai), redoOrder(drawn)) ? redoAi(ai) : null;
    const drawnStep = aiStep === null ? redo(drawn) : null;
    if (aiStep !== null) ai = aiStep.history;
    if (drawnStep !== null) drawn = drawnStep.history;
    back.push(aiStep?.entry.label ?? drawnStep?.label ?? "nothing");
  }
  assert.deepEqual(back, ["drawn 1", "ai 1", "drawn 2", "ai 2", "drawn 3"]);
});
