import { applyTemplate, countableIds, type Draft, type TaskData, withKind } from "./model.ts";
import { templateFor } from "./result-sets.ts";

export type TaskPrefill = {
  slideIds: string[];
  resultSetId: string | undefined;
  kind?: "count" | undefined;
};

export const taskPrefillOf = (search: {
  slide?: string | undefined;
  slides?: string[] | undefined;
  resultSet?: string | undefined;
  kind?: "count" | undefined;
}): TaskPrefill | undefined => {
  const slideIds = [
    ...new Set([...(search.slides ?? []), ...(search.slide === undefined ? [] : [search.slide])]),
  ];
  if (slideIds.length === 0 && search.kind === undefined) return undefined;
  return {
    slideIds,
    resultSetId: search.resultSet,
    ...(search.kind === undefined ? {} : { kind: search.kind }),
  };
};

export function resultSetChoiceFor(data: TaskData, resultSetId: string | undefined) {
  if (resultSetId === undefined) return undefined;
  return data.resultSets.find(
    (set) => set.id === resultSetId || Object.values(set.slideSets).includes(resultSetId),
  );
}

const knownSlideIds = (data: TaskData, prefill: TaskPrefill) => [
  ...new Set(prefill.slideIds.filter((id) => data.slides.some((slide) => slide.id === id))),
];

function askedToCount(draft: Draft, data: TaskData, wanted: string[]) {
  const fitting = countableIds(data, draft.resultSetId, wanted);
  return fitting.length > 0 ? fitting : wanted;
}

export function prefillApplied(draft: Draft, data: TaskData, prefill: TaskPrefill) {
  if (prefill.kind !== undefined && draft.kind !== prefill.kind) return false;
  const wanted = knownSlideIds(data, prefill);
  if (prefill.kind !== undefined && wanted.length === 0) return true;
  const expected = prefill.kind === "count" ? askedToCount(draft, data, wanted) : wanted;
  return (
    expected.length === draft.slideIds.length && expected.every((id) => draft.slideIds.includes(id))
  );
}

const countedBy = (draft: Draft, data: TaskData, maker: string | undefined): Draft =>
  maker === undefined || draft.touched.revs || !data.people.some((person) => person.id === maker)
    ? draft
    : { ...draft, reviewers: [maker] };

export function prefilledDraft(
  draft: Draft,
  data: TaskData,
  prefill: TaskPrefill,
  maker?: string,
): Draft {
  const slideIds = knownSlideIds(data, prefill);
  if (slideIds.length === 0) {
    return prefill.kind === undefined ? draft : withKind(draft, data, prefill.kind);
  }
  const base = prefill.kind === undefined ? draft : { ...draft, kind: prefill.kind };
  const picked: Draft = { ...base, slideIds, touched: { ...draft.touched, groups: true } };
  const set = resultSetChoiceFor(data, prefill.resultSetId);
  if (picked.kind === "count") {
    const asked = set?.objects.cells ? { ...picked, resultSetId: set.id } : picked;
    const named = asked.nameSet
      ? asked
      : { ...asked, name: data.names[asked.resultSetId] ?? asked.name };
    const counted = withKind(named, data, "count");
    return countedBy({ ...counted, slideIds: askedToCount(counted, data, slideIds) }, data, maker);
  }
  if (set === undefined) return picked;
  const fitting =
    picked.kind === "annotate"
      ? undefined
      : data.templates.find(
          (item) => item.id === templateFor(data.templates, picked.templateId, set.objects),
        );
  const next: Draft = {
    ...picked,
    resultSetId: set.id,
    name: picked.nameSet ? picked.name : (data.names[set.id] ?? picked.name),
    touched: { ...picked.touched, rset: true },
  };
  return fitting && fitting.id !== next.templateId ? applyTemplate(next, fitting, data) : next;
}
