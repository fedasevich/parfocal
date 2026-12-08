import assert from "node:assert/strict";
import { test } from "node:test";
import {
  rememberAboutTaskSeen,
  type SeenStorage,
  shouldOpenAboutTask,
} from "../src/screens/review/about-task-seen.ts";

const memory = (
  initial: Record<string, string> = {},
): SeenStorage & { items: Map<string, string> } => {
  const items = new Map(Object.entries(initial));
  return {
    items,
    getItem: (key) => items.get(key) ?? null,
    setItem: (key, value) => void items.set(key, value),
  };
};

test("About this task stays closed when the description is unchanged and opens again when it changes", () => {
  const storage = memory();
  const taskId = "task-1";
  const initialDescription = "Review tumor margins on all slides.";

  assert.equal(shouldOpenAboutTask(storage, taskId, initialDescription), true);

  rememberAboutTaskSeen(storage, taskId, initialDescription);
  assert.equal(shouldOpenAboutTask(storage, taskId, initialDescription), false);

  const updatedDescription = "Review tumor margins and lymphovascular invasion on all slides.";
  assert.equal(shouldOpenAboutTask(storage, taskId, updatedDescription), true);

  rememberAboutTaskSeen(storage, taskId, updatedDescription);
  assert.equal(shouldOpenAboutTask(storage, taskId, updatedDescription), false);
});

test("old plain task ID entries in storage count as not matching", () => {
  const storage = memory({
    "parfocal.task-about-seen": JSON.stringify(["task-1", "task-2"]),
  });

  assert.equal(shouldOpenAboutTask(storage, "task-1", "Check margins."), true);
  rememberAboutTaskSeen(storage, "task-1", "Check margins.");
  assert.equal(shouldOpenAboutTask(storage, "task-1", "Check margins."), false);
  assert.equal(shouldOpenAboutTask(storage, "task-2", "Check stain."), true);
});
