import { applyTemplate, type Draft, isAnnotate, type TaskData } from "./model.ts";
import { templateFor } from "./result-sets.ts";

export type TaskPrefill = { slideIds: string[]; resultSetId: string | undefined };

export const taskPrefillOf = (search: {
  slide?: string | undefined;
  slides?: string[] | undefined;
  resultSet?: string | undefined;
}): TaskPrefill | undefined => {
  const slideIds = [
    ...new Set([...(search.slides ?? []), ...(search.slide === undefined ? [] : [search.slide])]),
  ];
  return slideIds.length === 0 ? undefined : { slideIds, resultSetId: search.resultSet };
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

export function prefillApplied(draft: Draft, data: TaskData, prefill: TaskPrefill) {
  const wanted = knownSlideIds(data, prefill);
  return (
    wanted.length === draft.slideIds.length && wanted.every((id) => draft.slideIds.includes(id))
  );
}

export function prefilledDraft(draft: Draft, data: TaskData, prefill: TaskPrefill): Draft {
  const slideIds = knownSlideIds(data, prefill);
  if (slideIds.length === 0) return draft;
  const picked: Draft = { ...draft, slideIds, touched: { ...draft.touched, groups: true } };
  const set = resultSetChoiceFor(data, prefill.resultSetId);
  if (set === undefined) return picked;
  const fitting = isAnnotate(picked)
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
