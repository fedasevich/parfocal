import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { createElement, Fragment } from "react";
import { busyLayout, leadsWithIcon, pressWhileBusy } from "../src/lib/busy-press.ts";

const source = readFileSync(new URL("../src/components/button.tsx", import.meta.url), "utf8");

function FakeIcon() {
  return null;
}

const icon = createElement(FakeIcon);

test("a busy button blocks a second press and stops a form submit", () => {
  let presses = 0;
  const onPress = () => {
    presses += 1;
  };
  const idle = pressWhileBusy(false, onPress);
  assert.equal(idle, onPress);
  const busy = pressWhileBusy(true, onPress);
  let prevented = false;
  busy?.({
    preventDefault: () => {
      prevented = true;
    },
  });
  busy?.({ preventDefault: () => undefined });
  assert.equal(presses, 0);
  assert.equal(prevented, true);
});

test("the spinner takes the place of a leading icon and covers a text-only label", () => {
  assert.equal(busyLayout(false, ["Save"], [FakeIcon]), "idle");
  assert.equal(busyLayout(true, [icon, "Save"], [FakeIcon]), "icon");
  assert.equal(busyLayout(true, createElement("svg"), []), "icon");
  assert.equal(busyLayout(true, createElement(Fragment, null, icon, "Save"), [FakeIcon]), "icon");
  assert.equal(busyLayout(true, ["Save", icon], [FakeIcon]), "cover");
  assert.equal(busyLayout(true, "Save", [FakeIcon]), "cover");
  assert.equal(leadsWithIcon(undefined, [FakeIcon]), false);
});

test("a busy button draws the spinner and tells assistive technology it is busy", () => {
  assert.match(source, /aria-busy=\{busy \|\| undefined\}/);
  assert.match(source, /data-slot="button-spinner"/);
  assert.match(source, /className=\{cn\("animate-spin"/);
  assert.match(source, /<ButtonSpinner cover=\{false\} \/>/);
  assert.match(source, /<ButtonSpinner cover \/>/);
  assert.match(source, /onClick=\{pressWhileBusy\(busy, onClick\)\}/);
});

test("a covered label keeps the width and stays readable to screen readers", () => {
  assert.match(source, /data-slot="button-label"/);
  assert.match(source, /gap-\[inherit\] opacity-0/);
  assert.doesNotMatch(source, /button-label"[^>]*invisible/);
  assert.match(source, /\[&>\[data-slot=button-spinner\]\+svg\]:hidden/);
});
