import type { TaskDraft } from "@parfocal/api-client";
import { toApi } from "../review/display-model.ts";
import { type Draft, type LockKey, plainLight, type TaskData } from "./model.ts";

type SentDisplay = NonNullable<TaskDraft["display"]>;

const lockNames = {
  conf: "confidence",
  heat: "heatmap",
  cutoff: "score-cutoff",
  sets: "other-sets",
  order: "order",
} as const satisfies Record<Exclude<LockKey, "light">, string>;

const shownSetLimit = 20;

function otherSets(
  draft: Draft,
  data: Pick<TaskData, "resultSets">,
  slideIds: readonly string[],
): NonNullable<NonNullable<SentDisplay["defaults"]>["other_sets"]> {
  const shown = data.resultSets.filter(
    (set) => set.id !== draft.resultSetId && draft.display.sets?.[set.key],
  );
  const ids = shown.flatMap((set) => slideIds.flatMap((slide) => set.slideSets[slide] ?? []));
  return {
    reviewed_layer: draft.display.sets?.rev ?? true,
    result_set_ids: [...new Set(ids)].slice(0, shownSetLimit),
  };
}

export function taskDisplayOf(
  draft: Draft,
  data: Pick<TaskData, "resultSets" | "templates">,
  slideIds: readonly string[],
): SentDisplay | undefined {
  const preset = data.templates.find((item) => item.id === draft.templateId)?.preset;
  const { light, ...named } = draft.locks;
  const locks = Object.entries(named);
  const same = JSON.stringify(draft.display) === JSON.stringify(preset?.display ?? {});
  if (same && locks.length === 0 && light === undefined) return undefined;
  const { conf, heat, width, sets: _sets, ...rest } = draft.display;
  return {
    defaults: {
      ...toApi({
        ...rest,
        ...(conf === undefined ? {} : { confidence: conf }),
        ...(heat === undefined ? {} : { heatmap: heat }),
        ...(width === undefined ? {} : { width: String(width) }),
      }),
      other_sets: otherSets(draft, data, slideIds),
    },
    locks: Object.fromEntries(
      locks.map(([key, reason]) => [
        lockNames[key as keyof typeof lockNames],
        (reason ?? "").trim(),
      ]),
    ),
    ...(light === undefined
      ? {}
      : { slide_look: { ...(draft.light ?? plainLight), reason: light.trim() } }),
  };
}
