import {
  type StudyTemplateSummary,
  useGetMySettingLayers,
  useGetProject,
  useGetProjectScopeOptions,
  useGetReviewTaskDefaults,
  useListAvailability,
  useListProjectResultSets,
  useListProjectSlides,
  useListReviewerWorkload,
  useListStudyTemplateReviewDefaults,
  useListStudyTemplates,
  useListTenantMembers,
} from "@parfocal/api-client";
import { avatarColour } from "@parfocal/ui/lib/avatar-colours";
import type { failedToLoad } from "../load-failed.tsx";
import { okData } from "../placeholder.tsx";
import { toReviewStyle } from "../review/decision-style.ts";
import {
  andJoin,
  type DecisionKindKey,
  preselectedTemplate,
  type ReminderKey,
  reminderChoices,
  type SlideChoice,
  type SlideGroup,
  shortDate,
  type TaskData,
  type TemplateChoice,
  taskNameFor,
} from "./model.ts";
import {
  drawnChoice,
  drawnSource,
  drawnTaskName,
  groupResultSets,
  templateFor,
} from "./result-sets.ts";

const studyKinds: Record<string, string> = {
  "regions-and-cells": "Regions and cells",
  regions: "Regions",
  outlines: "Outlines",
  cells: "Cells",
  "reviewers-first": "Reviewers first",
  other: "Other",
};

const kindKeys = {
  certainty: "certainty5",
  agree: "agree",
  yesno: "yesno",
  blind: "blind",
} as const satisfies Record<ReturnType<typeof toReviewStyle>["kind"], DecisionKindKey>;

function presetDecision(
  template: StudyTemplateSummary,
  fallback: { kind: DecisionKindKey; agree_from: number; disagree_to: number },
): TemplateChoice["preset"]["decision"] {
  if (template.presets.decision?.style === undefined) {
    return {
      kind: fallback.kind,
      agreeFrom: fallback.agree_from,
      disagreeTo: fallback.disagree_to,
    };
  }
  const style = toReviewStyle(template.presets.decision);
  return { kind: kindKeys[style.kind], agreeFrom: style.agreeFrom, disagreeTo: style.disagreeTo };
}

function toGroups(slides: SlideChoice[], picked: string[]): SlideGroup[] {
  const groups: SlideGroup[] = [];
  for (const slide of slides.filter((candidate) => picked.includes(candidate.id))) {
    const key = slide.folderName ?? "outside";
    let group = groups.find((candidate) => candidate.key === key);
    if (!group) {
      group = {
        key,
        title: slide.folderName ? `Folder ${slide.folderName}` : "Outside any folder",
        sub: "",
        slideIds: [],
      };
      groups.push(group);
    }
    group.slideIds.push(slide.id);
  }
  return groups.map((group) => ({
    ...group,
    sub:
      group.key === "outside"
        ? andJoin(group.slideIds.map((id) => slides.find((slide) => slide.id === id)?.name ?? id))
        : group.sub,
  }));
}

const reminderOf = (days: number[]): ReminderKey =>
  reminderChoices.find((choice) => choice.days.join() === days.join())?.key ?? "none";

export function useTaskData(projectId: string): {
  data: TaskData | undefined;
  pending: boolean;
  failed: boolean;
  queries: Parameters<typeof failedToLoad>[0][];
} {
  const queries = {
    project: useGetProject(projectId),
    defaults: useGetReviewTaskDefaults(projectId),
    slides: useListProjectSlides(projectId),
    resultSets: useListProjectResultSets(projectId),
    templates: useListStudyTemplates(),
    templateDefaults: useListStudyTemplateReviewDefaults(),
    members: useListTenantMembers(),
    availability: useListAvailability(),
    workload: useListReviewerWorkload(),
    scopeOptions: useGetProjectScopeOptions(projectId),
  };
  const layers = useGetMySettingLayers();
  const all = Object.values(queries);
  const pending = all.some((query) => query.isPending) || layers.isPending;
  const failed = all.some((query) => query.isError);
  const needed = [...all, layers];
  const project = okData(queries.project.data);
  const defaults = okData(queries.defaults.data);
  const projectSlides = okData(queries.slides.data);
  const resultSets = okData(queries.resultSets.data);
  const templates = okData(queries.templates.data);
  const templateDefaults = okData(queries.templateDefaults.data);
  const members = okData(queries.members.data);
  const availability = okData(queries.availability.data) ?? [];
  const workload = okData(queries.workload.data);
  const scopeOptions = okData(queries.scopeOptions.data);
  if (
    !project ||
    !defaults ||
    !projectSlides ||
    !resultSets ||
    !templates ||
    !templateDefaults ||
    !members ||
    !workload ||
    !scopeOptions
  ) {
    return { data: undefined, pending, failed, queries: needed };
  }
  const grouped = groupResultSets(resultSets);
  const groupedSetId = (id: string) => grouped.groupOf.get(id) ?? id;
  const slides: SlideChoice[] = projectSlides.map((slide) => ({
    id: slide.id,
    name: slide.folder ? `${slide.label} · ${slide.stain}` : slide.label,
    folderName: slide.folder?.name ?? null,
    sets: [
      ...new Set(slide.result_set_ids.map(groupedSetId)),
      ...((slide.drawn_count ?? 0) > 0 ? [drawnSource] : []),
    ],
  }));
  const drawnSlides = slides.filter((slide) => slide.sets.includes(drawnSource)).length;
  const sources = [...grouped.choices, ...(drawnSlides ? [drawnChoice(drawnSlides)] : [])];
  const firstSource =
    defaults.result_set_id || !drawnSlides ? groupedSetId(defaults.result_set_id) : drawnSource;
  const groups = toGroups(slides, defaults.slide_ids);
  const choices: TemplateChoice[] = templates.flatMap((template: StudyTemplateSummary) => {
    const extra = templateDefaults.templates.find((item) => item.template_id === template.id);
    if (!extra) return [];
    return [
      {
        id: template.id,
        name: template.name,
        version: `v${template.version}`,
        kind: studyKinds[template.study_kind] ?? "Other",
        retired: template.retired_at !== null,
        formQuestions: template.presets.opinion_form?.questions ?? null,
        preset: {
          scope: extra.scope_kinds,
          scopeOptions: {
            cells: extra.scope_options.cells,
            low: extra.scope_options.low,
            roi: extra.scope_options.rois,
            unsure: extra.scope_options.unsure_zones,
          },
          decision: presetDecision(template, extra.decision),
          display: extra.display,
          form: extra.opinion_form,
          blind: template.presets.blinding ?? true,
          hide: template.presets.first_read ?? false,
          start: template.presets.start_mode === "viewer" ? "full" : "guided",
          split: template.presets.split === "even" ? "even" : "all",
        },
      },
    ];
  });
  const awayUntil = new Map(
    availability.filter((item) => item.status === "away").map((item) => [item.user_id, item.until]),
  );
  const reviewing = new Set(
    project.members.filter((member) => member.role !== "viewer").map((member) => member.user_id),
  );
  const people = workload.flatMap((load) => {
    const member = members.find((candidate) => candidate.user_id === load.user_id);
    if (!member) return [];
    const until = awayUntil.get(member.user_id);
    return [
      {
        id: member.user_id,
        name: member.display_name,
        initials: member.initials,
        colour: avatarColour(member.avatar_colour),
        title: member.title ?? "",
        openTasks: load.open_tasks,
        awayUntil: until ? shortDate(until) : null,
        joins: !reviewing.has(member.user_id),
      },
    ];
  });
  const workspaceDefault = okData(layers.data)?.lab.values["default_study_template"];
  const data: TaskData = {
    code: defaults.code,
    taskId: defaults.task_id,
    projectId,
    projectName: project.name,
    projectCode: project.code,
    today: defaults.today,
    slides,
    groups,
    resultSets: sources,
    names: {
      ...Object.fromEntries(
        defaults.names.map((item) => [groupedSetId(item.result_set_id), taskNameFor(item.name)]),
      ),
      ...(drawnSlides ? { [drawnSource]: drawnTaskName } : {}),
    },
    templates: choices,
    defaultTemplateId: templateFor(
      choices,
      preselectedTemplate(
        defaults.study_template_id,
        typeof workspaceDefault === "string" ? workspaceDefault : null,
        choices,
      ),
      sources.find((set) => set.id === firstSource)?.objects ?? {
        regions: true,
        cells: true,
        zones: true,
      },
    ),
    people,
    rois: scopeOptions.rois,
    zones: scopeOptions.unsure_zones.map((zone) => ({
      key: zone.key,
      cells: zone.cells_per_slide,
    })),
    forms: templateDefaults.opinion_forms,
    defaults: {
      resultSetId: firstSource,
      reviewerIds: defaults.reviewer_ids,
      due: defaults.due_on,
      reminders: reminderOf(defaults.reminder_days),
    },
  };
  return { data, pending, failed, queries: needed };
}
