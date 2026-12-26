import type { TaskDraft } from "@parfocal/api-client";
import { type Draft, type ScopeKind, scopeKinds, type TaskData } from "./model.ts";

type Scope = NonNullable<TaskDraft["scope"]>;

const scopeOf = (kind: Exclude<ScopeKind, "roi">, options: Draft["scopeOptions"]): Scope => {
  if (kind === "cells") return { kind: "random-cells", count: Number(options.cells) };
  if (kind === "low") return { kind: "cells-below-score", score: Number(options.low) };
  if (kind === "unsure") {
    return { kind: "unsure-zones", zones: options.unsure.map((key) => Number(key.slice(1))) };
  }
  return { kind: "all-regions" };
};

const roisOf = (draft: Draft, { rois }: Pick<TaskData, "rois">): string[] | null =>
  draft.scope.roi
    ? rois.filter((roi) => draft.scopeOptions.roi.includes(roi.key)).map((roi) => roi.name)
    : null;

export function scopeFields(
  draft: Draft,
  data: Pick<TaskData, "rois">,
): Required<Pick<TaskDraft, "scope" | "extra_scopes" | "only_inside">> {
  const [first, ...rest] = scopeKinds(draft).map((kind) => scopeOf(kind, draft.scopeOptions));
  return {
    scope: first ?? { kind: "all-regions" },
    extra_scopes: rest,
    only_inside: roisOf(draft, data),
  };
}

export const joiningPeople = (
  reviewers: readonly string[],
  data: Pick<TaskData, "people">,
): TaskData["people"] =>
  data.people.filter((person) => person.joins === true && reviewers.includes(person.id));
