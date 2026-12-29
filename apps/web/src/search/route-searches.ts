import type { SlideStorage, State } from "@parfocal/api-client";
import * as z from "zod/mini";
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
import { viewerTabs } from "../screens/viewer/viewer-tabs.ts";
import { searchScopes } from "../shell/search-hits.ts";
import { viewerLayouts } from "../viewer/viewer-layout.ts";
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

const forwardsAll = () => true;

const oldWorkspaces = ["review", "annotate"] as const;

const armTools = [...stayTools, "smart"] as const;

export const inviteSearch = lenientSearch({
  token: z.optional(z.string().check(z.minLength(1))),
  scene: sceneField(onboardingScenes.invite, ["landing", "account"]),
});

export const adminSearch = lenientSearch({
  section: z.optional(z.enum(adminSections)),
  scene: sceneField(onboardingScenes.admin, [
    "tplnew",
    "tpledit",
    "addmodel",
    "addtested",
    "addfail",
    "addmap",
  ]),
  modal: z.optional(z.enum(adminModals)),
  request: z.optional(z.string().check(z.maxLength(64))),
});

export const developerSearch = lenientSearch({
  scene: sceneField(mockScenes.developer),
  section: z.optional(z.enum(developerSectionKeys)),
  renderer: z.optional(z.enum(rendererKeys)),
});

export const myWorkSearch = lenientSearch({
  tab: z.optional(z.enum(["review", "assigned", "all"])),
  sel: z.optional(z.string()),
  q: z.optional(z.string()),
  project: z.optional(z.string()),
  status: z.optional(z.enum(statusChoices.map((choice) => choice.value) as [State, ...State[]])),
  set: z.optional(z.string()),
  reviewer: z.optional(z.string()),
  storage: z.optional(
    z.enum(storageChoices.map((choice) => choice.value) as [SlideStorage, ...SlideStorage[]]),
  ),
  scene: sceneField(["review", "preview", "anna", "all", "allpreview"]),
});

export const homeSearch = lenientSearch({
  scene: sceneField(["launch", "new"]),
});

export const popoutSearch = lenientSearch({
  mode: z.optional(z.enum(viewerModes)),
  kind: z.optional(z.enum(["minimap", "inspector"])),
  project: z.optional(z.string()),
  slide: z.optional(z.string()),
  task: z.optional(z.string()),
  tab: z.optional(z.enum(viewerTabs)),
  object: z.optional(z.string()),
});

export const runModelSearch = lenientSearch({
  scene: sceneField(mockScenes.runmodel),
  slides: z.optional(z.array(z.string())),
  model: z.optional(z.string()),
});

export const aiRunsSearch = lenientSearch({
  run: z.optional(z.string()),
});

export const slideSearch = lenientSearch({
  task: z.optional(z.string()),
  x: z.optional(z.number().check(z.gte(0), z.lte(1))),
  y: z.optional(z.number().check(z.gte(0), z.lte(1))),
  z: z.optional(z.number().check(z.gte(0), z.lte(100_000))),
  object: z.optional(z.string()),
  with: z.optional(z.string()),
  set: z.optional(z.string()),
  withSet: z.optional(z.string()),
  tool: z.optional(z.enum(armTools)),
  layout: z.optional(z.enum(viewerLayouts)),
  tab: z.optional(z.enum(viewerTabs)),
  mode: z.optional(z.enum(viewerModes)),
  workspace: z.optional(z.enum(oldWorkspaces)),
});

export type SlideSearch = ReturnType<typeof slideSearch.read>;

export const projectSearch = lenientSearch({
  tab: z._default(z.enum(["slides", "results", "tasks", "report", "settings", "people"]), "slides"),
  status: z.optional(z.string()),
  q: z.optional(z.string()),
  sets: z.optional(z.string()),
  folder: z.optional(z.string()),
  modal: z.optional(z.enum(["addcls"])),
  add: z.optional(z.string()),
  taskq: z.optional(z.string()),
  state: z.optional(z.enum(taskStatusKeys)),
  kind: z.optional(z.enum(taskKinds)),
  reviewer: z.optional(z.string()),
  due: z.optional(z.enum(taskDueChoices)),
  changed: z.optional(z.enum(taskChangedChoices)),
  waiting: z.optional(z.boolean()),
  sort: z.optional(z.enum(taskSorts)),
  scene: sceneField(mockScenes.project),
});

export const newAnnotateSearch = lenientSearch({
  step: z.optional(z.enum(annotateStepKeys)),
  preset: z.optional(z.enum(presetKeys)),
  slides: z.optional(z.array(z.string())),
});

export const annotateSearch = lenientSearch(
  {
    task: z.optional(z.string()),
    scene: sceneField(mockScenes.annotate),
    tool: z.optional(z.enum(["smart"])),
  },
  forwardsAll,
);

export const liveSearch = lenientSearch(
  {
    task: z.optional(z.string()),
    workspace: z.optional(z.enum(oldWorkspaces)),
    tab: z.optional(z.enum(viewerTabs)),
  },
  forwardsAll,
);

export const annotateTaskSearch = lenientSearch(
  {
    task: z.optional(z.string()),
    scene: sceneField(annotateTaskSceneKeys),
    tab: z.optional(z.enum(viewerTabs)),
  },
  forwardsAll,
);

export const newTaskSearch = lenientSearch({
  scene: sceneField(mockScenes.task),
  step: z.optional(z.enum(["kind", "slides", "reviewers", "check", "how", "send", "sent"])),
  modal: z.optional(z.enum(["addslides", "dpreview"])),
  task: z.optional(z.string()),
  slide: z.optional(z.string()),
  slides: z.optional(z.array(z.string())),
  resultSet: z.optional(z.string()),
  copy: z.optional(z.string()),
  kind: z.optional(z.enum(["count"])),
});

export const countResultsSearch = lenientSearch({
  slide: z.optional(z.string()),
});

export const uploadSearch = lenientSearch({
  scene: sceneField(mockScenes.upload, ["empty", "files", "check", "progress", "done"]),
  flow: z.optional(z.string()),
  formats: z.optional(z.enum(mockScenes.formats)),
  source: z.optional(z.enum(["link"])),
});

export const setupSearch = lenientSearch({
  step: z.optional(z.enum(onboardingScenes.setup)),
  scene: sceneField(onboardingScenes.setup),
});

export const settingsSearch = lenientSearch({
  scene: sceneField(mockScenes.settings),
  q: z.optional(z.string()),
});

export const searchPageSearch = lenientSearch({
  scope: z.optional(z.enum(searchScopeValues)),
  q: z.optional(z.string()),
});

export const cellsSearch = lenientSearch({
  slide: z.optional(z.string()),
});

export const commentsSearch = lenientSearch({
  slide: z.optional(z.string()),
  thread: z.optional(z.string()),
});

export const guidedSearch = lenientSearch({
  slide: z.optional(z.string()),
  object: z.optional(z.string()),
  x: z.optional(z.number()),
  y: z.optional(z.number()),
  z: z.optional(z.number().check(z.positive(), z.lte(100))),
  scene: sceneField(mockScenes.guided),
  submitted: z.optional(z.boolean()),
  tab: z.optional(z.enum(["review", "comments", "display"])),
});

export const signOffSearch = lenientSearch({
  scene: sceneField(mockScenes.signoff),
});

export const signUpSearch = lenientSearch({
  scene: sceneField(onboardingScenes.signup, ["form", "verify"]),
  return_to: z.optional(z.string()),
});

export const signInSearch = lenientSearch({
  scene: sceneField(onboardingScenes.signin, [
    "email",
    "sso",
    "passkey",
    "passkeyqr",
    "forgot",
    "reset",
  ]),
  return_to: z.optional(z.string()),
  sso: z.optional(z.literal("none")),
  ended: z.optional(z.pipe(z.coerce.number(), z.int().check(z.gte(1), z.lte(24)))),
  code: z.optional(z.unknown()),
  user_id: z.optional(z.unknown()),
});

export const notificationsSearch = lenientSearch({
  size: z.optional(z.pipe(z.coerce.number(), z.int().check(z.gte(1), z.lte(200)))),
});

export const teamSearch = lenientSearch(
  {
    scene: sceneField(mockScenes.team, ["reassign", "nudge", "signoff"]),
    tab: z.optional(z.enum(["people", "timing"])),
    project: z.optional(z.string()),
    reviewer: z.optional(z.string()),
    status: z.optional(z.enum(["behind", "not-started", "on-track", "away", "done"])),
    sort: z.optional(z.enum(["attention", "left", "name"])),
    task: z.optional(z.string()),
    focus: z.optional(z.string()),
  },
  (key, value) => key === "tab" && value === "done",
);

export const worklistSearch = lenientSearch({
  rows: z.optional(z.int().check(z.gte(0), z.lte(50_000))),
  mode: z.optional(z.enum(["virtual", "plain"])),
});

export const evaluationSearch = lenientSearch({
  scene: sceneField(mockScenes.evaluation, ["report", "arrange"]),
  view: z.optional(z.enum(["pdf"])),
  versions: z.optional(z.number()),
});

export const submittedSearch = lenientSearch({
  slide: z.optional(z.string()),
});
export type ProjectSearch = ReturnType<typeof projectSearch.read>;
