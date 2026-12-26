import assert from "node:assert/strict";
import { test } from "node:test";
import type { Evaluation } from "@parfocal/api-client";
import {
  comparisonRows,
  comparisonSlidesOf,
  durationText,
  headlineTiles,
  methodsLines,
  opinionRows,
  percentWithInterval,
  reasonRows,
  sharedTiles,
  withInterval,
} from "../src/screens/evaluation/numbers.ts";

const evaluation = {
  reasons: [
    ["artefact", 3],
    ["wrong_class", 9],
    ["boundary_off", 3],
    ["not_class", 5],
  ],
  opinions: [{ counts: { "5": 2, "10": 1, "1": 4 } }],
} as unknown as Evaluation;

test("disagreement reasons are sorted by size, largest first, ties by name", () => {
  assert.deepEqual(
    reasonRows(evaluation).map((row) => [row.label, row.count]),
    [
      ["Wrong cell type", 9],
      ["Not this class", 5],
      ["Artefact or fold", 3],
      ["Boundary is off", 3],
    ],
  );
});

test("an agreement rate reads as a percent with its range", () => {
  assert.equal(
    percentWithInterval({ value: 0.94, interval: { low: 0.93, high: 0.95 } }),
    "94% (93% to 95%)",
  );
  assert.equal(percentWithInterval({ value: 0 }), "0%");
  assert.equal(percentWithInterval({ value: null }), "n/a");
});

test("opinion answers run in score order", () => {
  assert.deepEqual(
    opinionRows(evaluation).map((row) => row.count),
    [4, 2, 1],
  );
});

const withNumbers = (sensitivity: number, cells: number, disagree: number, f1 = 0.91) =>
  ({
    overall: [
      {
        kind: "region",
        sensitivity: { value: sensitivity, interval: { low: 0.77, high: 0.95 } },
        precision: { value: 0.9, interval: { low: 0.81, high: 0.97 } },
        f1,
        f1_interval: { low: 0.84, high: 0.95 },
      },
    ],
    dice: { Tumor: { value: 0.8, interval: { low: 0.72, high: 0.86 } } },
    mean_kappa: 0.7,
    mean_kappa_interval: { low: 0.56, high: 0.81 },
    cell_agreement_with_ai: { value: cells, interval: { low: 0.89, high: 0.92 } },
    decisions: {
      style: "agree",
      counts_as: null,
      answers: { agree: 40, disagree },
      counted: { agree: 40, disagree },
    },
    bootstrap_seed: 42,
    bootstrap_resamples: 2000,
  }) as unknown as Evaluation;

test("a comparison lists each measure including F1 for both tasks with the change", () => {
  const rows = comparisonRows(withNumbers(0.92, 0.91, 10, 0.91), withNumbers(0.84, 0.87, 12, 0.87));
  assert.deepEqual(rows[0], {
    label: "Sensitivity, regions",
    left: "0.92",
    right: "0.84",
    change: "-0.08",
  });
  assert.equal(rows[1]?.change, "same");
  assert.deepEqual(rows[2], {
    label: "F1, regions",
    left: "0.91",
    right: "0.87",
    change: "-0.04",
  });
  const cells = rows.find((row) => row.label === "Cells agreed with the AI");
  assert.deepEqual([cells?.left, cells?.right, cells?.change], ["91%", "87%", "-4 points"]);
  assert.equal(rows.at(-1)?.change, "+2");
});

test("headline tiles and values include Wilson and bootstrap intervals when enabled", () => {
  const sample = withNumbers(0.8846, 0.9098, 10, 0.902);
  assert.equal(withInterval(0.902, { low: 0.84, high: 0.95 }), "0.90 (0.84 to 0.95)");
  assert.equal(withInterval(null, { low: 0.84, high: 0.95 }), "n/a");
  const tiles = headlineTiles(sample, undefined, 2, true);
  assert.deepEqual(
    tiles.map((tile) => [tile.label, tile.value, tile.interval]),
    [
      ["Sensitivity, regions", "0.88", "0.77 to 0.95"],
      ["Precision, regions", "0.90", "0.81 to 0.97"],
      ["F1, regions", "0.90", "0.84 to 0.95"],
      ["Dice, regions", "0.80", "0.72 to 0.86"],
      ["Cohen's κ, reviewers", "0.70", "0.56 to 0.81"],
      ["Cells agreed with the AI", "91%", "89% to 92%"],
    ],
  );
  const hidden = headlineTiles(sample, ["f1", "cell-agreement"], 2, false);
  assert.deepEqual(
    hidden.map((tile) => tile.interval),
    [null, null],
  );
});

test("slide durations and methods lines state overall F1 and the slide bootstrap rule", () => {
  assert.equal(durationText(null), null);
  assert.equal(durationText(840_000), "14 min");
  assert.equal(durationText(4_500_000), "1 h 15 min");
  const lines = methodsLines(withNumbers(0.8846, 0.9098, 10, 0.902), [], () => "Dr Novak");
  assert.ok(lines.some((line) => line.includes("Overall F1 is 0.90 (0.84 to 0.95) for regions.")));
  assert.equal(
    lines.at(-1),
    "Proportions carry 95% Wilson intervals. Kappa, F1 and Dice carry 95% percentile bootstrap intervals over slides (2000 resamples, seed 42). The numbers follow version 1 of Parfocal's counting rules.",
  );
});

test("the comparison says the slide sets differ when the two tasks have different slide counts", () => {
  assert.deepEqual(comparisonSlidesOf(1, 7), { kind: "differ", left: 1, right: 7 });
  assert.deepEqual(comparisonSlidesOf(7, 7), { kind: "same-size", slides: 7 });
  assert.deepEqual(comparisonSlidesOf(12, 3), { kind: "differ", left: 12, right: 3 });
});

test("a shared report shows the Dice over all slides and no AI scores for drawn outlines", () => {
  const rate = (value: number) => ({ value, numerator: 1, denominator: 1, interval: null });
  const shared = {
    overall: [],
    dice: { Stroma: rate(0.1), Tumor: rate(0.9) },
    overall_dice: rate(0.5),
    mean_kappa: 0.4,
    cell_agreement_with_ai: rate(1),
  };
  const labels = (ai: boolean) =>
    sharedTiles({ ...shared, ai_result: ai }).map((tile) => tile.label);
  const dice = sharedTiles(shared).find((tile) => tile.label === "Dice, regions");
  assert.equal(dice?.value, "0.50");
  assert.equal(labels(true).length, 6);
  assert.deepEqual(labels(false), ["Cohen's κ, reviewers"]);
});
