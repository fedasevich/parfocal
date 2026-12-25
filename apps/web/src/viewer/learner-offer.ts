import type { ReviewObject } from "@parfocal/api-client";
import type { ReviewSession } from "../screens/review/review-data.ts";
import { storedType, typeOptions, typesCells } from "../screens/review/type-bar.ts";

export const correctionsBeforeLearning = 10;

const classIds: ReadonlySet<string> = new Set(
  typeOptions.map((option) => option.id).filter((id) => id !== "keep" && id !== "notcell"),
);

export type TypeLabels = {
  readonly cells: readonly ReviewObject[];
  readonly labels: ReadonlyMap<string, string>;
  readonly corrections: number;
};

export function typeLabelsOf(
  session: Pick<ReviewSession, "objects" | "decisions" | "classes" | "style">,
): TypeLabels {
  const cells = typesCells(session.style)
    ? session.objects.filter((item) => item.kind === "cell" && classIds.has(item.class_name))
    : [];
  const labels = new Map<string, string>();
  let corrections = 0;
  for (const cell of cells) {
    const decision = session.decisions.get(cell.object);
    if (decision === undefined) continue;
    const picked = storedType(session.style, cell, session.classes, decision);
    const label = picked === "keep" ? cell.class_name : picked;
    if (label === undefined || !classIds.has(label)) continue;
    labels.set(cell.object, label);
    if (label !== cell.class_name) corrections += 1;
  }
  return { cells, labels, corrections };
}
