import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { cellField, type FieldCells } from "../../src/nuclei/cell-fields.ts";
import type { FieldMapKind } from "../../src/overlay/field-maps.ts";

const patches = [
  { x: 0, score: 230, classIndex: 0, cells: 400 },
  { x: 4000, score: 60, classIndex: 1, cells: 100 },
];

function cellsOf(kind: FieldMapKind, hidden: readonly number[] = []): FieldCells {
  const rows = patches.flatMap((patch) =>
    Array.from({ length: patch.cells }, (_, index) => ({
      x: patch.x + ((index * 37) % 1000),
      y: (index * 91) % 1000,
      score: patch.score,
      classIndex: patch.classIndex,
    })),
  );
  return {
    kind,
    hidden,
    count: rows.length,
    x: Float32Array.from(rows, (row) => row.x),
    y: Float32Array.from(rows, (row) => row.y),
    score: Uint8Array.from(rows, (row) => row.score),
    diagonal: Uint16Array.from(rows, () => 20),
    classIndex: Uint8Array.from(rows, (row) => row.classIndex),
  };
}

function valueAt(cells: FieldCells, x: number, y: number): number {
  const field = cellField(cells);
  assert.ok(field !== null);
  const { area, width, height, values } = field.grid;
  const column = Math.floor(((x - area.x) / area.width) * width);
  const row = Math.floor(((y - area.y) / area.height) * height);
  return values[row * width + column] ?? Number.NaN;
}

describe("maps made from saved cells", () => {
  it("gives the mean saved score where the cells are and nothing between them", () => {
    const cells = cellsOf("confidence");
    assert.ok(Math.abs(valueAt(cells, 500, 500) - 230 / 255) < 0.01);
    assert.ok(Math.abs(valueAt(cells, 4500, 500) - 60 / 255) < 0.01);
    assert.ok(Number.isNaN(valueAt(cells, 2500, 500)));
  });

  it("gives a crowded place more density than a thin one", () => {
    const cells = cellsOf("density");
    assert.ok(valueAt(cells, 500, 500) > valueAt(cells, 4500, 500) * 2);
  });

  it("counts cells for each square pixel near the real number", () => {
    const top = cellField(cellsOf("density"))?.topPerSquarePixel ?? 0;
    assert.ok(top > 400 / 1000 ** 2 && top < 1600 / 1000 ** 2, String(top));
  });

  it("leaves out a hidden class", () => {
    const field = cellField(cellsOf("confidence", [1]));
    assert.ok(field !== null && field.grid.area.x + field.grid.area.width < 2000);
    assert.equal(cellField(cellsOf("confidence", [0, 1])), null);
  });
});
