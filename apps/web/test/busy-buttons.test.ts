import assert from "node:assert/strict";
import { test } from "node:test";
import { findActionButtons, formatList } from "./busy-buttons-scan.ts";

test("every button whose handler starts a request is busy or skipped for a stated reason", () => {
  const buttons = findActionButtons();
  const missing = buttons.filter((button) => !button.busy && !button.skipped);
  assert.ok(buttons.length > 100, "the scan found the buttons");
  assert.deepEqual(missing, [], formatList(buttons));
});
