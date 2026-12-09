import type { ReviewTaskDetail } from "@parfocal/api-client";
import { toReviewStyle } from "../review/decision-style.ts";
import {
  applyTemplate,
  type DecisionKindKey,
  type Draft,
  drawnSource,
  pairKey,
  type ReminderKey,
  reminderChoices,
  type ScopeKind,
  slidesInTask,
  type TaskData,
} from "./model.ts";

const styleKeys: Record<string, DecisionKindKey> = {
  certainty: "certainty5",
  agree: "agree",
  "yes-no": "yesno",
  blind: "blind",
};

const scopeFlags: Record<string, ScopeKind> = {
  "all-regions": "regions",
  "random-cells": "cells",
  "cells-below-score": "low",
  "inside-rois": "roi",
  "unsure-zones": "unsure",
};

const reminderOf = (days: number[], fallback: ReminderKey): ReminderKey =>
  reminderChoices.find((choice) => choice.days.join() === days.join())?.key ?? fallback;

export function reviewersOfTask(task: ReviewTaskDetail, data: TaskData): string[] {
  const known = new Set(data.people.map((person) => person.id));
  return [...new Set(task.slides.flatMap((slide) => slide.reviewer_ids))].filter((id) =>
    known.has(id),
  );
}

function withTaskScope(base: Draft, task: ReviewTaskDetail): Draft {
  const kinds = task.scopes.flatMap((scope) => scopeFlags[scope.kind] ?? []);
  if (kinds.length === 0) return base;
  return {
    ...base,
    scope: {
      regions: kinds.includes("regions"),
      cells: kinds.includes("cells"),
      low: kinds.includes("low"),
      roi: kinds.includes("roi") && base.scopeOptions.roi.length > 0,
      unsure: kinds.includes("unsure") && base.scopeOptions.unsure.length > 0,
    },
    scopeOptions: {
      ...base.scopeOptions,
      cells:
        task.scopes.find((scope) => scope.kind === "random-cells")?.count ??
        base.scopeOptions.cells,
      low:
        task.scopes.find((scope) => scope.kind === "cells-below-score")?.score ??
        base.scopeOptions.low,
    },
  };
}

export function duplicatedDraft(
  current: Draft,
  data: TaskData,
  task: ReviewTaskDetail,
  name: string,
): Draft {
  const annotate = task.kind === "annotate";
  const knownSlides = new Set(data.slides.map((slide) => slide.id));
  const slideIds = task.slides.map((slide) => slide.slide_id).filter((id) => knownSlides.has(id));
  const firstSet = task.slides.find((slide) => slide.result_set_id !== null)?.result_set_id;
  const group = data.resultSets.find((set) =>
    Object.values(set.slideSets).includes(firstSet ?? ""),
  );
  const resultSetId =
    firstSet === undefined && !annotate ? drawnSource : (group?.id ?? current.resultSetId);
  const template = data.templates.find(
    (candidate) => candidate.id === task.study_template_id && !candidate.retired,
  );
  const fromTemplate = template && !annotate ? applyTemplate(current, template, data) : current;
  const base = annotate ? fromTemplate : withTaskScope(fromTemplate, task);
  const reviewers = reviewersOfTask(task, data);
  const style = toReviewStyle(task.decision);
  const draft: Draft = {
    ...base,
    kind: annotate ? "annotate" : "review",
    check: annotate ? { ...base.check, hasResult: firstSet !== undefined } : base.check,
    blindFirst: annotate ? task.blind_first === true : base.blindFirst,
    slideIds,
    resultSetId,
    name,
    nameSet: true,
    description: task.description ?? "",
    reviewers,
    invites: [],
    split: "all",
    per: {},
    decision: {
      kind: styleKeys[task.decision.style ?? "certainty"] ?? "certainty5",
      agreeFrom: style.agreeFrom,
      disagreeTo: style.disagreeTo,
    },
    blind: task.blinded,
    hide: task.ai_hidden_first_read,
    start: task.start_mode === "viewer" ? "full" : "guided",
    due: task.due_on !== null && task.due_on >= data.today ? task.due_on : current.due,
    reminders: reminderOf(task.reminder_days, current.reminders),
    touched: { ...current.touched, groups: true, rset: true },
  };
  const pairs = new Map(task.slides.map((slide) => [slide.slide_id, new Set(slide.reviewer_ids)]));
  const slides = slidesInTask(draft, data);
  const everyone = slides.every((slide) =>
    reviewers.every((id) => pairs.get(slide.id)?.has(id) === true),
  );
  if (everyone) return draft;
  return {
    ...draft,
    split: "per",
    per: Object.fromEntries(
      slides.flatMap((slide) =>
        reviewers.map((id) => [pairKey(slide.id, id), pairs.get(slide.id)?.has(id) === true]),
      ),
    ),
  };
}
