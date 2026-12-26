import type { EditDraft, ReviewEdit } from "@parfocal/api-client";
import { type Whole, wholeOf } from "../annotations/whole-shape.ts";
import { ringOfFix } from "./ring-of-fix.ts";

export type ReviewFix = {
  readonly classId: string | null;
  readonly geometry: EditDraft["geometry"];
  readonly deleted: boolean;
  readonly at: string;
};

export type ReviewPart = {
  readonly object: string;
  readonly outline: number[];
  readonly whole?: Whole | undefined;
};

export type ReviewFate =
  | { readonly kind: "split"; readonly parts: readonly ReviewPart[] }
  | { readonly kind: "merged"; readonly into: string };

const parentOf = (object: string) => object.replace(/[a-z]+$/, "");

export function fatesOf(edits: readonly ReviewEdit[]): Map<string, ReviewFate> {
  const fates = new Map<string, ReviewFate>();
  for (const edit of edits) {
    if (edit.merged_into !== null)
      fates.set(edit.object, { kind: "merged", into: edit.merged_into });
  }
  for (const edit of edits) {
    const parent = parentOf(edit.object);
    if (parent === edit.object || edit.retired !== null || edit.merged_into !== null) continue;
    const outline = ringOfFix(fixOfEdit(edit));
    if (outline === null) continue;
    const whole = wholeOf(edit.geometry);
    const part = { object: edit.object, outline, ...(whole === undefined ? {} : { whole }) };
    const now = fates.get(parent);
    const parts = now?.kind === "split" ? now.parts : [];
    fates.set(parent, { kind: "split", parts: [...parts, part] });
  }
  return fates;
}

export const fixOfEdit = (edit: ReviewEdit): ReviewFix => ({
  classId: edit.class_id,
  geometry: edit.geometry as EditDraft["geometry"],
  deleted: edit.deleted,
  at: edit.updated_at,
});
