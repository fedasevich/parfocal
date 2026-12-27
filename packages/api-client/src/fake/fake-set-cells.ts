import { HttpResponse } from "msw";
import { pagedCellSource } from "./paged-cell-source.ts";

export const fakeSetCellCount = 900;

export const fakeSetCells = pagedCellSource({ cells: fakeSetCellCount, classes: 2 });

export const cellBytes = (bytes: Uint8Array<ArrayBuffer>, kind: string) =>
  new HttpResponse(bytes, { headers: { "Content-Type": `application/vnd.parfocal.${kind}` } });
