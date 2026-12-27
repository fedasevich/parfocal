import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  brownAt,
  brownWeights,
  type CellStain,
  cellDarkness,
  cellStateIndexes,
  cellStates,
  darknessBars,
  type StainDirection,
  type StainMarkName,
  stainNumbers,
} from "../../src/nuclei/cell-stain.ts";

type Example = {
  cells: { number: number; class: number; density: [number, number, number] }[];
  cases: {
    name: string;
    rules: {
      cutoffs: number[];
      undefined: number;
      classes_left_out: number[];
      hematoxylin?: StainDirection;
      dab?: StainDirection;
    };
    marks: Record<string, StainMarkName>;
    states: string[];
    numbers: {
      positive: number;
      negative: number;
      undefined: number;
      positive_share: number | null;
      h_score: number | null;
    };
  }[];
};

const example = JSON.parse(
  readFileSync(new URL("../../../test-fixtures/stain-counting.json", import.meta.url), "utf8"),
) as Example;
const usualBlue: StainDirection = [0.65, 0.704, 0.286];
const usualBrown: StainDirection = [0.268, 0.57, 0.776];
const channel = (at: 0 | 1 | 2) => Uint16Array.from(example.cells, (cell) => cell.density[at]);
const stain: CellStain = {
  count: example.cells.length,
  white: [240, 240, 240],
  red: channel(0),
  green: channel(1),
  blue: channel(2),
};
const classes = Uint8Array.from(example.cells, (cell) => cell.class);
const rowOf = (cell: number) => example.cells.findIndex((item) => item.number === cell);

for (const { name, rules, marks, states, numbers } of example.cases) {
  test(`the shared example counts as written: ${name}`, () => {
    const weights = brownWeights(rules.hematoxylin ?? usualBlue, rules.dab ?? usualBrown);
    assert.ok(weights);
    const found = cellStateIndexes(
      cellDarkness(stain, weights),
      classes,
      new Map(Object.entries(marks).map(([cell, mark]) => [Number(cell), mark])),
      rowOf,
      {
        cutoffs: rules.cutoffs,
        undefined: rules.undefined,
        hematoxylin: usualBlue,
        dab: usualBrown,
        classesLeftOut: new Set(rules.classes_left_out),
      },
    );
    assert.deepEqual(
      Array.from(found, (at) => cellStates[at]),
      states,
    );
    const told = stainNumbers(found, rules.cutoffs.length === 3);
    assert.deepEqual(
      {
        positive: told.positive,
        negative: told.negative,
        undefined: told.undefined,
        positive_share: told.positiveShare,
        h_score: told.hScore,
      },
      numbers,
    );
  });
}

test("two stains of the same color have no weights", () => {
  assert.equal(brownWeights(usualBlue, [0.651, 0.703, 0.287]), null);
  assert.equal(brownWeights(usualBlue, [0, 0, 0]), null);
});

test("the bars hold every measured cell and tell how many lie past the end", () => {
  const found = darknessBars(Float64Array.of(-0.1, 0, 0.5, 0.99, 1.4, Number.NaN), 4, 1);
  assert.deepEqual([...found.bars], [2, 0, 1, 2]);
  assert.equal(found.above, 1);
});

test("no stain is the white of the glass and more stain is darker brown", () => {
  assert.deepEqual(brownAt(0, usualBrown, [244, 243, 242]), [244, 243, 242]);
  const [red, green, blue] = brownAt(0.6, usualBrown, [244, 243, 242]);
  assert.ok(red > green && green > blue && red < 244);
});
