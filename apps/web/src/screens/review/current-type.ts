import type { ReviewDecision, ReviewObject } from "@parfocal/api-client";
import type { ProjectClass } from "@parfocal/ui/lib/decision-answers";
import type { ClassPalette } from "../../shell/display-defaults.ts";
import { paintFor } from "../../viewer/class-paint.ts";
import { classPhrase } from "./disagree-reasons.ts";
import type { Answer } from "./review-state.ts";

export type Retype = Pick<ReviewDecision, "reasons" | "reason_class_id" | "updated_at">;

export type TypeFix = { readonly classId: string | null; readonly at: string };

type Typed = Pick<ReviewObject, "class_name">;

type NamedClass = Pick<ProjectClass, "id" | "name">;

export function currentType(
  object: Typed,
  classes: readonly NamedClass[],
  decision: Retype | undefined,
  fix?: TypeFix,
): string {
  const nameOf = (id: string | null | undefined) =>
    id ? classes.find((item) => item.id === id)?.name : undefined;
  const fixed = nameOf(fix?.classId);
  const decided = decision?.reasons.includes("wrong_class")
    ? nameOf(decision.reason_class_id)
    : undefined;
  if (decision !== undefined && fix !== undefined && decided !== undefined && fixed !== undefined) {
    return Date.parse(decision.updated_at) >= Date.parse(fix.at) ? decided : fixed;
  }
  return fixed ?? decided ?? object.class_name;
}

export function answeredType(
  object: Typed,
  classes: readonly NamedClass[],
  answer: Pick<Answer, "reasons"> | undefined,
): string {
  const chosen = classes.find((item) =>
    answer?.reasons.includes(`It is ${classPhrase(item.name)}`),
  );
  return chosen?.name ?? object.class_name;
}

export function typeColour(
  name: string,
  classes: readonly ProjectClass[],
  palette: ClassPalette,
): string {
  const rows = classes.map((item) => ({ id: item.id ?? "", name: item.name, colour: item.color }));
  return paintFor(name, rows, null, palette).hex;
}

export function retypesKey(decisions: ReadonlyMap<string, Retype>): string {
  return JSON.stringify(
    [...decisions].flatMap(([object, { reasons, reason_class_id, updated_at }]) =>
      reasons.includes("wrong_class") ? [[object, { reasons, reason_class_id, updated_at }]] : [],
    ),
  );
}

export const retypesOf = (key: string): ReadonlyMap<string, Retype> =>
  new Map(JSON.parse(key) as [string, Retype][]);
