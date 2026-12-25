import type { SlideStorage, State } from "@parfocal/api-client";
import { z } from "zod";
import { taskScenes } from "../screens/annotate-task/scene-list.ts";
import { annotateStepKeys, presetKeys } from "../screens/annotate-task/step-keys.ts";
import { developerSectionKeys, rendererKeys } from "../screens/developer/developer-keys.ts";
import { statusChoices, storageChoices } from "../screens/my-work/slide-filters.ts";
import { adminModals, adminSections, onboardingScenes } from "../screens/onboarding/scenes.ts";
import {
  taskChangedChoices,
  taskDueChoices,
  taskKinds,
  taskSorts,
  taskStatusKeys,
} from "../screens/project/task-list-view.ts";
import { stayTools } from "../screens/review/review-rail.ts";
import { mockScenes } from "../screens/scenes.ts";
import { viewerTabs } from "../screens/viewer/viewer-scenes.ts";
import { searchScopes } from "../shell/search-hits.ts";
import { oldCompareScenes, viewerLayouts } from "../viewer/viewer-layout.ts";
import { viewerModes } from "../viewer/viewer-mode.ts";
import { lenientSearch } from "./lenient-search.ts";
import { sceneField } from "./scene-harness.ts";

const annotateTaskSceneKeys = taskScenes.map((item) => item.scene) as [
  (typeof taskScenes)[number]["scene"],
  ...(typeof taskScenes)[number]["scene"][],
];

const searchScopeValues = searchScopes.map((scope) => scope.value) as [
  (typeof searchScopes)[number]["value"],
  ...(typeof searchScopes)[number]["value"][],
];

const viewerScenes = [...mockScenes.viewer, ...mockScenes.layers, ...mockScenes.navigator] as const;

const forwardsAll = () => true;

const oldWorkspaces = ["review", "annotate"] as const;

const armTools = [...stayTools, "smart"] as const;

export const inviteSearch = lenientSearch({
  token: z.string().min(1).optional(),
  scene: sceneField(onboardingScenes.invite, ["landing", "account"]),
});

export const adminSearch = lenientSearch({
  section: z.enum(adminSections).optional(),
  scene: sceneField(onboardingScenes.admin, [
    "tplnew",
    "tpledit",
    "addmodel",
    "addtested",
    "addfail",
    "addmap",
  ]),
  modal: z.enum(adminModals).optional(),
  request: z.string().max(64).optional(),
});

export const developerSearch = lenientSearch({
  scene: sceneField(mockScenes.developer),
  section: z.enum(developerSectionKeys).optional(),
  renderer: z.enum(rendererKeys).optional(),
});

export const myWorkSearch = lenientSearch({
  tab: z.enum(["review", "assigned", "all"]).optional(),
  sel: z.string().optional(),
  q: z.string().optional(),
  project: z.string().optional(),
  status: z.enum(statusChoices.map((choice) => choice.value) as [State, ...State[]]).optional(),
  set: z.string().optional(),
  reviewer: z.string().optional(),
  storage: z
    .enum(storageChoices.map((choice) => choice.value) as [SlideStorage, ...SlideStorage[]])
    .optional(),
  scene: sceneField(["review", "preview", "anna", "all", "allpreview"]),
});

export const homeSearch = lenientSearch({
  scene: sceneField(["launch", "new"]),
});

export const popoutSearch = lenientSearch({
  mode: z.enum(viewerModes).optional(),
  kind: z.enum(["minimap", "inspector"]).optional(),
  project: z.string().optional(),
  slide: z.string().optional(),
  task: z.string().optional(),
  scene: sceneField(viewerScenes),
  tab: z.enum(viewerTabs).optional(),
  object: z.string().optional(),
});

export const runModelSearch = lenientSearch({
  scene: sceneField(mockScenes.runmodel),
  slides: z.array(z.string()).optional(),
  model: z.string().optional(),
});

export const aiRunsSearch = lenientSearch({
  run: z.string().optional(),
});

export const slideSearch = lenientSearch(
  {
    task: z.string().optional(),
    x: z.number().min(0).max(1).optional(),
    y: z.number().min(0).max(1).optional(),
    z: z.number().min(0).max(20).optional(),
    object: z.string().optional(),
    with: z.string().optional(),
    set: z.string().optional(),
    withSet: z.string().optional(),
    scene: sceneField(viewerScenes),
    tool: z.enum(armTools).optional(),
    across: z.string().optional(),
    focus: z.boolean().optional(),
    layout: z.enum(viewerLayouts).optional(),
    peek: z.boolean().optional(),
    tab: z.enum(viewerTabs).optional(),
    modal: z.enum(["preset"]).optional(),
    pagedCells: z.number().int().optional(),
    mode: z.enum(viewerModes).optional(),
    workspace: z.enum(oldWorkspaces).optional(),
  },
  (key, value) => key === "scene" && oldCompareScenes.has(value),
);

export type SlideSearch = ReturnType<typeof slideSearch.read>;

export const projectSearch = lenientSearch({
  tab: z.enum(["slides", "results", "tasks", "report", "settings", "people"]).default("slides"),
  status: z.string().optional(),
  q: z.string().optional(),
  sets: z.string().optional(),
  folder: z.string().optional(),
  modal: z.enum(["addcls"]).optional(),
  add: z.string().optional(),
  taskq: z.string().optional(),
  state: z.enum(taskStatusKeys).optional(),
  kind: z.enum(taskKinds).optional(),
  reviewer: z.string().optional(),
  due: z.enum(taskDueChoices).optional(),
  changed: z.enum(taskChangedChoices).optional(),
  waiting: z.boolean().optional(),
  sort: z.enum(taskSorts).optional(),
  scene: sceneField(mockScenes.project),
});

export const newAnnotateSearch = lenientSearch({
  step: z.enum(annotateStepKeys).optional(),
  preset: z.enum(presetKeys).optional(),
  slides: z.array(z.string()).optional(),
});

export const annotateSearch = lenientSearch(
  {
    task: z.string().optional(),
    scene: sceneField(mockScenes.annotate),
    tool: z.enum(["smart"]).optional(),
  },
  forwardsAll,
);

export const liveSearch = lenientSearch(
  {
    task: z.string().optional(),
    workspace: z.enum(oldWorkspaces).optional(),
    tab: z.enum(viewerTabs).optional(),
  },
  forwardsAll,
);

export const annotateTaskSearch = lenientSearch(
  {
    task: z.string().optional(),
    scene: sceneField(annotateTaskSceneKeys),
    tab: z.enum(viewerTabs).optional(),
  },
  forwardsAll,
);

export const newTaskSearch = lenientSearch({
  scene: sceneField(mockScenes.task),
  step: z.enum(["kind", "slides", "reviewers", "check", "how", "send", "sent"]).optional(),
  modal: z.enum(["addslides", "dpreview"]).optional(),
  task: z.string().optional(),
  slide: z.string().optional(),
  slides: z.array(z.string()).optional(),
  resultSet: z.string().optional(),
  copy: z.string().optional(),
});

export const uploadSearch = lenientSearch({
  scene: sceneField(mockScenes.upload, ["empty", "files", "check", "progress", "done"]),
  flow: z.string().optional(),
  formats: z.enum(mockScenes.formats).optional(),
  source: z.enum(["link"]).optional(),
});

export const setupSearch = lenientSearch({
  step: z.enum(onboardingScenes.setup).optional(),
  scene: sceneField(onboardingScenes.setup),
});

export const settingsSearch = lenientSearch({
  scene: sceneField(mockScenes.settings),
  q: z.string().optional(),
});

export const searchPageSearch = lenientSearch({
  scope: z.enum(searchScopeValues).optional(),
  q: z.string().optional(),
});

export const cellsSearch = lenientSearch({
  slide: z.string().optional(),
  scene: sceneField(mockScenes.gallery),
});

export const commentsSearch = lenientSearch({
  slide: z.string().optional(),
  thread: z.string().optional(),
});

export const guidedSearch = lenientSearch({
  slide: z.string().optional(),
  object: z.string().optional(),
  x: z.number().optional(),
  y: z.number().optional(),
  z: z.number().positive().max(100).optional(),
  scene: sceneField(mockScenes.guided),
  submitted: z.boolean().optional(),
  tab: z.enum(["review", "comments", "display"]).optional(),
});

export const signOffSearch = lenientSearch({
  scene: sceneField(mockScenes.signoff),
});

export const signUpSearch = lenientSearch({
  scene: sceneField(onboardingScenes.signup, ["form", "verify"]),
});

export const signInSearch = lenientSearch({
  scene: sceneField(onboardingScenes.signin, [
    "email",
    "sso",
    "passkey",
    "passkeyqr",
    "forgot",
    "reset",
    "lock",
    "lockkey",
  ]),
  return_to: z.string().optional(),
  sso: z.literal("none").optional(),
  ended: z.coerce.number().int().min(1).max(24).optional(),
  code: z.unknown().optional(),
  user_id: z.unknown().optional(),
});

export const notificationsSearch = lenientSearch({
  size: z.coerce.number().int().min(1).max(200).optional(),
});

export const teamSearch = lenientSearch(
  {
    scene: sceneField(mockScenes.team, ["reassign", "nudge", "signoff"]),
    tab: z.enum(["people", "timing"]).optional(),
    project: z.string().optional(),
    reviewer: z.string().optional(),
    status: z.enum(["behind", "not-started", "on-track", "away", "done"]).optional(),
    sort: z.enum(["attention", "left", "name"]).optional(),
    task: z.string().optional(),
    focus: z.string().optional(),
  },
  (key, value) => key === "tab" && value === "done",
);

export const worklistSearch = lenientSearch({
  rows: z.number().int().min(0).max(50_000).optional(),
  mode: z.enum(["virtual", "plain"]).optional(),
});

export const evaluationSearch = lenientSearch({
  scene: sceneField(mockScenes.evaluation, ["report", "arrange"]),
  view: z.enum(["pdf"]).optional(),
  versions: z.number().optional(),
});

export const submittedSearch = lenientSearch({
  slide: z.string().optional(),
});
export type ProjectSearch = ReturnType<typeof projectSearch.read>;
