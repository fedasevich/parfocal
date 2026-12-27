import { HttpResponse } from "msw";
import { pagedCellSource } from "./paged-cell-source.ts";

const cellsKey = "parfocal.fake.cells";
const scaleKey = "parfocal.fake.cell-scale";
const usualCells = 900;

const wanted = (key: string, usual: number) =>
  (typeof sessionStorage === "undefined" ? 0 : Number(sessionStorage.getItem(key))) || usual;

export const fakeTouchingCells = [375, 376] as const;

export const fakeSetCellCount = wanted(cellsKey, usualCells);

export const fakeSetCells = pagedCellSource({
  cells: fakeSetCellCount,
  classes: 2,
  scale: wanted(scaleKey, 1),
  touching: fakeTouchingCells,
});

export const cellBytes = (bytes: Uint8Array<ArrayBuffer>, kind: string) =>
  new HttpResponse(bytes, { headers: { "Content-Type": `application/vnd.parfocal.${kind}` } });
