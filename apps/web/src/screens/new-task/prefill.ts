import { applyTemplate, type Draft, isAnnotate, type TaskData } from "./model.ts";
import { templateFor } from "./result-sets.ts";

export type TaskPrefill = { slideId: string; resultSetId: string | undefined };

export const taskPrefillOf = (search: {
  slide?: string | undefined;
  resultSet?: string | undefined;
}): TaskPrefill | undefined =>
  search.slide === undefined ? undefined : { slideId: search.slide, resultSetId: search.resultSet };

export function resultSetChoiceFor(data: TaskData, resultSetId: string | undefined) {
  if (resultSetId === undefined) return undefined;
  return data.resultSets.find(
    (set) => set.id === resultSetId || Object.values(set.slideSets).includes(resultSetId),
  );
}

export function prefilledDraft(draft: Draft, data: TaskData, prefill: TaskPrefill): Draft {
  if (!data.slides.some((slide) => slide.id === prefill.slideId)) return draft;
  const picked: Draft = {
    ...draft,
    groups: Object.fromEntries(data.groups.map((group) => [group.key, false])),
    extraSlides: [prefill.slideId],
  };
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
