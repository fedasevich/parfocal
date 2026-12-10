import type { ProjectChange, ProjectRole } from "../generated/api.ts";
import type { PersonKey, ScenarioProject } from "./scenario.ts";
import { groupedProject } from "./scenario-case-overlays.ts";
import { studyTemplates } from "./scenario-task.ts";

export type ProjectDefaults = {
  colour: number;
  blinded: boolean;
  ai_hidden_first_read: boolean;
  study_template_id: string | null;
  match_iou: number;
  match_distance_um: number;
  protocol: string;
};

const storageKey = "parfocal.fake.project-settings";

type Stored = Record<string, Partial<ProjectDefaults>>;

let memory: Stored = {};

const device = (): Storage | null => (typeof localStorage === "undefined" ? null : localStorage);

const readStored = (): Stored => {
  try {
    const kept = device()?.getItem(storageKey);
    return kept === null || kept === undefined ? memory : (JSON.parse(kept) as Stored);
  } catch {
    return memory;
  }
};

const writeStored = (next: Stored): void => {
  memory = next;
  try {
    device()?.setItem(storageKey, JSON.stringify(next));
  } catch {
    return;
  }
};

export const projectDefaultsOf = (project: ScenarioProject): ProjectDefaults => ({
  colour: project.colour,
  blinded: true,
  ai_hidden_first_read: false,
  study_template_id:
    studyTemplates.find((template) => template.name === project.studyTemplate)?.id ?? null,
  match_iou: 0.5,
  match_distance_um: 4,
  protocol: "",
  ...readStored()[project.id],
});

export const changeProjectDefaults = (project: ScenarioProject, change: ProjectChange) => {
  const defaults = projectDefaultsOf(project);
  const kept = Object.fromEntries(
    Object.entries(change).filter(
      ([field, value]) => value !== undefined && value !== null && field in defaults,
    ),
  );
  const all = readStored();
  writeStored({ ...all, [project.id]: { ...all[project.id], ...kept } });
};

export const groupedProjectRoles: Record<string, "owner" | "reviewer" | "viewer"> = {
  LM: "owner",
  SM: "reviewer",
  TB: "reviewer",
  JR: "viewer",
};

export const seededRoleOf = (project: ScenarioProject, key: PersonKey): ProjectRole | null =>
  project.code === groupedProject ? (groupedProjectRoles[key] ?? null) : null;
