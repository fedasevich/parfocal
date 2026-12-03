import { type ScenarioWorkspace, uuid, workspaces } from "./scenario.ts";
import { fakeStudyWorkspaceName } from "./study-participant.ts";

const scenarioWorkspaceId = workspaces[0]?.id ?? null;

export const fakeStudyWorkspaceKey = "parfocal.fake.study-workspace";

const studyWorkspace: ScenarioWorkspace = {
  id: uuid(2, 3),
  slug: "cvut-study",
  name: fakeStudyWorkspaceName,
  subtitle: "Usability study",
  organisation: "ČVUT",
  kind: "research",
};

function studyWorkspaceOn(): boolean {
  try {
    return globalThis.localStorage?.getItem(fakeStudyWorkspaceKey) === "on";
  } catch {
    return false;
  }
}

export const fakeWorkspaces = (): ScenarioWorkspace[] =>
  studyWorkspaceOn() ? [...workspaces, studyWorkspace] : workspaces;

let active = scenarioWorkspaceId;
let suspendedSlug: string | null = null;

export function activeFakeWorkspace(): string | null {
  return active;
}

export function inScenarioWorkspace(): boolean {
  return active === scenarioWorkspaceId || (studyWorkspaceOn() && active === studyWorkspace.id);
}

export type FakeSwitch = "switched" | "not-a-member" | "tenant-suspended";

export function switchFakeWorkspace(tenantId: string): FakeSwitch {
  const chosen = fakeWorkspaces().find((workspace) => workspace.id === tenantId);
  if (chosen === undefined) return "not-a-member";
  if (chosen.slug === suspendedSlug) return "tenant-suspended";
  active = tenantId;
  return "switched";
}

export function setFakeSuspendedWorkspace(slug: string | null): void {
  suspendedSlug = slug;
}

export function resetFakeWorkspace(): void {
  active = scenarioWorkspaceId;
}

export const fakeStudyWorkspaceId = (): string | null =>
  studyWorkspaceOn() ? studyWorkspace.id : active;
