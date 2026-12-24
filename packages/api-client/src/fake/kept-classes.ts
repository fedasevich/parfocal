import type { ProjectClass } from "../generated/api.ts";

const storageKey = "parfocal.fake.project-classes";

const read = (): Record<string, ProjectClass[]> =>
  JSON.parse(globalThis.sessionStorage?.getItem(storageKey) ?? "{}") as Record<
    string,
    ProjectClass[]
  >;

export const keptClasses = (projectId: string): ProjectClass[] | undefined => read()[projectId];

export function keepClasses(projectId: string, classes: ProjectClass[]): void {
  globalThis.sessionStorage?.setItem(
    storageKey,
    JSON.stringify({ ...read(), [projectId]: classes }),
  );
}
