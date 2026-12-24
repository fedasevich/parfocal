import assert from "node:assert/strict";
import { test } from "node:test";
import { keyText } from "../src/lib/key-text.ts";

const pairs: [mac: string, other: string][] = [
  ["⌘K", "Ctrl+K"],
  ["⌘,", "Ctrl+,"],
  ["⌘\\", "Ctrl+\\"],
  ["⇧⌘G", "Ctrl+Shift+G"],
  ["⌃⌘Q", "Ctrl+Win+Q"],
  ["⌥1 … ⌥6", "Alt+1 … Alt+6"],
  ["⇧Arrows", "Shift+Arrows"],
  ["⇧ adds to the selection", "Shift adds to the selection"],
  ["⌫", "Backspace"],
  ["Outline needs ⌘ or ⌃", "Outline needs Ctrl"],
  ["Keys with ⌘, ⌃ or ⌥ keep working.", "Keys with Ctrl or Alt keep working."],
  ["A key with ⌘, ⌃, ⌥ or ⇧. Any place", "A key with Ctrl, Alt or Shift. Any place"],
  ["Z then G", "Z then G"],
];

test("keys keep their symbols on a Mac and get their names elsewhere", () => {
  for (const [mac, other] of pairs) {
    assert.equal(keyText(mac, true), mac);
    assert.equal(keyText(mac, false), other);
    assert.equal(keyText(other, false), other);
  }
});
