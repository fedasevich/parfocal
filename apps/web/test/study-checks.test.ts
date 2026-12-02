import assert from "node:assert/strict";
import { test } from "node:test";
import type { ReviewObject } from "@parfocal/api-client";
import { zonesMostUnsureFirst } from "@parfocal/ui/lib/findings-layout";
import { placesOfSample } from "../src/screens/viewer/zone-cells.ts";
import {
  backAtCloseUp,
  type CheckCamera,
  type CheckMemory,
  checkMet,
  isCloseUp,
  type PageProbe,
  round5Tasks,
  type StudyContext,
  showsWholeSlide,
} from "../src/study/study-model.ts";
import { doneAfterMs, giveUpAfterMs, readDelayMs } from "../src/study/study-timing.ts";
import { reachedPlace } from "../src/viewer/sampled-places.ts";

const context: StudyContext = {
  slides: [],
  resume: null,
  participant: {
    projectId: "p",
    reviewTask: "rt",
    reviewSlide: "rs",
    signOutSlide: "ss",
    queueTask: "qt",
    queueSlide: "qs",
    annotateTask: "at",
    annotateSlide: "as",
    cellTask: "ct",
    cellSlide: "cs",
  },
};

const task = (id: string) => {
  const found = round5Tasks.find((entry) => entry.id === id);
  assert.ok(found, id);
  return found;
};

const probe = (attributes: Record<string, string>, extra: Partial<PageProbe> = {}): PageProbe => ({
  url: "/projects/p/slides/cs?task=ct",
  count: () => 0,
  text: () => "",
  attribute: (_selector, name) => attributes[name] ?? null,
  ...extra,
});

test("the buttons wait as the protocol says", () => {
  assert.equal(readDelayMs, 5_000);
  assert.equal(doneAfterMs, 10_000);
  assert.equal(giveUpAfterMs, 90_000);
});

test("only the task the app cannot check keeps I'm done", () => {
  const unchecked = round5Tasks
    .filter((entry) => entry.check === undefined)
    .map((entry) => entry.id);
  assert.deepEqual(unchecked, ["patient-details"]);
});

test("change-type counts only Immune answers given after it started", () => {
  const memory: CheckMemory = {};
  const changeType = task("change-type");
  assert.equal(checkMet(changeType, context, probe({ "data-retyped-immune": "1" }), memory), false);
  assert.equal(checkMet(changeType, context, probe({ "data-retyped-immune": "1" }), memory), false);
  assert.equal(checkMet(changeType, context, probe({ "data-retyped-immune": "2" }), memory), true);
});

test("check-cells ends once four more cells have an answer", () => {
  const memory: CheckMemory = {};
  const cells = task("check-cells");
  assert.equal(checkMet(cells, context, probe({}), memory), false);
  assert.equal(memory.baseline, undefined);
  assert.equal(checkMet(cells, context, probe({ "data-answered-cells": "1" }), memory), false);
  assert.equal(checkMet(cells, context, probe({ "data-answered-cells": "4" }), memory), false);
  assert.equal(checkMet(cells, context, probe({ "data-answered-cells": "5" }), memory), true);
});

test("queue-decision needs a decision on the participant's first queue slide", () => {
  const queue = task("queue-decision");
  const seen: string[] = [];
  const page = probe(
    {},
    {
      count: (selector) => {
        seen.push(selector);
        return selector.includes('~="qs"') ? 1 : 0;
      },
    },
  );
  assert.equal(checkMet(queue, context, page), true);
  assert.ok(seen.every((selector) => !selector.includes("{")));
});

const camera = (zoom: number, x = 500, y = 400): CheckCamera => ({
  x,
  y,
  zoom,
  w: 1000,
  h: 800,
  vw: 1000,
  vh: 800,
});

test("whole-slide ends after a peek and a return to the close-up", () => {
  const whole = task("whole-slide");
  assert.equal(whole.map, "always");
  const memory: CheckMemory = {};
  let now = camera(0);
  let peekOpen = 0;
  const page = probe({}, { camera: () => now, count: () => peekOpen });
  const step = () => checkMet(whole, context, page, memory);
  assert.equal(step(), false);
  now = camera(3, 300, 300);
  assert.equal(step(), false);
  assert.equal(step(), false);
  assert.deepEqual(memory.closeUp, camera(3, 300, 300));
  peekOpen = 1;
  assert.equal(step(), false);
  assert.equal(memory.peeked, true);
  assert.equal(step(), false);
  peekOpen = 0;
  assert.equal(step(), true);
});

test("a fit counts as the peek and only a camera near the close-up counts as back", () => {
  assert.equal(showsWholeSlide(camera(0)), true);
  assert.equal(isCloseUp(camera(0)), false);
  assert.equal(isCloseUp(camera(2)), true);
  assert.equal(backAtCloseUp(camera(3, 300, 300), camera(3.5, 320, 310)), true);
  assert.equal(backAtCloseUp(camera(3, 300, 300), camera(0, 300, 300)), false);
  assert.equal(backAtCloseUp(camera(3, 300, 300), camera(3, 700, 600)), false);
});

const cell = (object: string, score: number): ReviewObject => ({
  object,
  kind: "cell",
  number: Number(object.slice(1)),
  class_name: "Tumor",
  score,
  size_mm: null,
  other_class: "Immune",
});

test("a sparse cell sample still forms places, least sure first", () => {
  const spots: Record<string, { x: number; y: number }> = {
    C1: { x: 100, y: 100 },
    C2: { x: 160, y: 140 },
    C3: { x: 30_000, y: 20_000 },
    C4: { x: 30_050, y: 20_090 },
    C5: { x: 15_000, y: 9_000 },
  };
  const cells = [
    cell("C1", 0.9),
    cell("C2", 0.8),
    cell("C3", 0.55),
    cell("C4", 0.5),
    cell("C5", 0.7),
  ];
  const places = placesOfSample(cells, (object) => spots[object]);
  assert.ok(places.length >= 2);
  assert.deepEqual(
    places[0]?.cells.map((item) => item.object),
    ["C4", "C3"],
  );
  assert.equal(places[0]?.id, "zone-1");
  const listed = zonesMostUnsureFirst(
    places.map((place) => ({
      id: place.id,
      name: place.name,
      cells: place.total.length,
      unsure: place.cells.length,
      open: place.cells.length,
      certainty: place.certainty,
    })),
  );
  assert.equal(listed[0]?.id, "zone-1");
  assert.equal(reachedPlace(places[0], null, "C3"), true);
  assert.equal(reachedPlace(places[0], "zone-1", null), true);
  assert.equal(reachedPlace(places[0], "zone-2", "C1"), false);
});

test("cells with no position form no places", () => {
  assert.deepEqual(
    placesOfSample([cell("C1", 0.5), cell("C2", 0.5)], () => undefined),
    [],
  );
});
