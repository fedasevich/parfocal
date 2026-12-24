import assert from "node:assert/strict";
import { test } from "node:test";
import type { ReviewObject } from "@parfocal/api-client";
import {
  hoverCellOf,
  placedCellAt,
  placedCells,
  setHoverCell,
} from "../src/viewer/cell-hover-data.ts";
import { placeHoverCard } from "../src/viewer/cell-hover-place.ts";

const square = (x: number, y: number) => [x, y, x + 10, y, x + 10, y + 10, x, y + 10];

const cell = (
  object: string,
  class_name: string,
  extra: Partial<ReviewObject> = {},
): ReviewObject => ({
  object,
  kind: "cell",
  number: Number(object.slice(1)),
  class_name,
  score: 0.6,
  size_mm: null,
  other_class: "Immune",
  ...extra,
});

const look = {
  hidden: false,
  confidence: "number",
  classes: [],
  palette: "standard",
  decision: undefined,
  fix: undefined,
} as unknown as Parameters<typeof hoverCellOf>[1];

test("with only the top score stored the card lists that one and invents nothing", () => {
  const { certainty } = hoverCellOf(cell("C1", "Tumor"), look);
  assert.equal(certainty?.form, "number");
  assert.deepEqual(
    certainty.calls.map(({ name, probability }) => [name, probability]),
    [["Tumor", 0.6]],
  );
});

test("the confidence setting decides what the card tells", () => {
  const item = cell("C1", "Tumor", { probabilities: [{ class_name: "Tumor", probability: 0.6 }] });
  assert.equal(hoverCellOf(item, { ...look, confidence: "hidden" }).certainty, null);
  assert.equal(hoverCellOf(item, { ...look, confidence: "color" }).certainty?.form, "color");
  assert.deepEqual(hoverCellOf(item, { ...look, hidden: true }), {
    id: "C1",
    type: null,
    aiType: null,
    certainty: null,
  });
});

test("the pointer finds the cell below it and not a neighbour", () => {
  const objects = [
    cell("C1", "Tumor", { outline: square(0, 0) }),
    cell("C2", "Tumor", { outline: square(12, 0) }),
    cell("C3", "Tumor"),
  ];
  const placed = placedCells(objects, new Map(), new Map());
  assert.equal(placed.length, 2);
  assert.equal(placedCellAt(placed, { x: 9, y: 5 }, 4)?.object.object, "C1");
  assert.equal(placedCellAt(placed, { x: 13, y: 5 }, 4)?.object.object, "C2");
  assert.equal(placedCellAt(placed, { x: 60, y: 5 }, 4), null);
});

test("a set's cell lists its stored shares, highest first, with the AI's type after an edit", () => {
  const paints = [
    { name: "Tumor", hex: "#ff0000" },
    { name: "Stroma", hex: "#00ff00" },
  ] as unknown as Parameters<typeof setHoverCell>[1];
  const shown = setHoverCell(
    { number: 7, classIndex: 0, aiClassIndex: 1, score: 0.8, shares: [0.2, 0.8] },
    paints,
    { hidden: false, confidence: "number" },
  );
  assert.equal(shown.type?.name, "Tumor");
  assert.equal(shown.aiType?.name, "Stroma");
  assert.equal(shown.certainty?.form, "number");
  assert.deepEqual(
    shown.certainty.calls.map((call) => call.name),
    ["Stroma", "Tumor"],
  );
});

test("the card moves to a free side at each edge and off a blocked side", () => {
  const card = { width: 200, height: 100 };
  const area = { width: 800, height: 600 };
  const box = (left: number, top: number) => ({ left, top, right: left + 20, bottom: top + 20 });
  assert.equal(placeHoverCard(box(100, 300), card, area).side, "right");
  assert.equal(placeHoverCard(box(770, 300), card, area).side, "left");
  assert.equal(
    placeHoverCard(box(100, 300), card, area, [{ left: 125, top: 300, right: 300, bottom: 325 }])
      .side,
    "above",
  );
  for (const [x, y] of [
    [0, 0],
    [780, 580],
    [0, 580],
    [780, 0],
  ] as const) {
    const { left, top } = placeHoverCard(box(x, y), card, area);
    assert.ok(left >= 8 && left + card.width <= area.width - 8);
    assert.ok(top >= 8 && top + card.height <= area.height - 8);
  }
});

test("a strip tile's card sits above the strip, or above what stands on it", () => {
  const card = { width: 200, height: 100 };
  const area = { width: 800, height: 600 };
  const tile = { left: 300, top: 520, right: 340, bottom: 560 };
  const strip = { left: 200, top: 480, right: 780, bottom: 590 };
  const plain = placeHoverCard(tile, card, area, [strip], strip);
  assert.equal(plain.side, "above");
  assert.equal(plain.top + card.height, strip.top - 10);
  const bar = { left: 250, top: 430, right: 450, bottom: 470 };
  const lifted = placeHoverCard(tile, card, area, [strip, bar], strip);
  assert.equal(lifted.top + card.height, bar.top - 10);
});
