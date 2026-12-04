import { delay, HttpResponse, http, type RequestHandler } from "msw";
import type { ProjectDraft, Workspace } from "../generated/api.ts";
import {
  folders,
  type ProjectCode,
  projects,
  type ScenarioProject,
  sampleOutline,
  sampleProject,
  scenarioNow,
  uuid,
} from "./scenario.ts";
import { toProject } from "./scenario-handlers.ts";
import { fakeStudySeat } from "./study-seat.ts";
import { fakeView } from "./view.ts";

let sampleDelayMs = 0;

export function setFakeSampleDelay(ms: number): void {
  sampleDelayMs = Math.max(0, Math.floor(ms));
}

const seededProjects = projects.length;
const seededFolders = folders.length;

export const resetCreatedRecords = () => {
  for (const created of folders.slice(seededFolders)) {
    const owner = projects.find((project) => project.code === created.project);
    if (owner) owner.counts.folders -= 1;
  }
  projects.length = seededProjects;
  folders.length = seededFolders;
};

const problem = (status: number, title: string, code: string) =>
  HttpResponse.json(
    { type: "about:blank", title, status, code },
    { status, headers: { "content-type": "application/problem+json" } },
  );

const nextProjectNumber = () =>
  Math.max(...projects.map((project) => Number(project.code.slice(1)))) + 1;

export const createdRecordHandlers = (): RequestHandler[] => [
  http.post("*/api/me/workspaces", async ({ request }) => {
    const draft = (await request.json()) as {
      name?: string;
      logo?: string | null;
      logo_colour?: string | null;
    };
    const name = draft.name?.trim() ?? "";
    if (name === "") return problem(422, "That request is not complete", "invalid-request");
    const workspace: Workspace = {
      tenant_id: uuid(1, 900),
      role: "researcher",
      admin_rights: true,
      slug: name.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
      name,
      kind: "research",
      status: "active",
      organisation_name: name,
      logo: draft.logo ?? name.slice(0, 2).toUpperCase(),
      logo_colour: draft.logo_colour ?? "#2f6fdf",
    };
    return HttpResponse.json(workspace, { status: 201 });
  }),
  http.get("*/api/sample-project", () => HttpResponse.json(sampleOutline)),
  http.post("*/api/projects/sample", async () => {
    if (sampleDelayMs > 0) await delay(sampleDelayMs);
    return HttpResponse.json(
      {
        ...toProject(projects[0] as ScenarioProject),
        id: sampleProject.id,
        code: sampleProject.code,
        name: sampleProject.name,
        sample: true,
      },
      { status: 201 },
    );
  }),
  http.post("*/api/projects", async ({ request }) => {
    const draft = (await request.json()) as ProjectDraft;
    if (fakeStudySeat() !== undefined) {
      return problem(
        403,
        "A study participant works only in the project prepared for them",
        "study-participant-refused",
      );
    }
    const number = nextProjectNumber();
    const project: ScenarioProject = {
      code: `P${String(number).padStart(2, "0")}` as ProjectCode,
      id: uuid(3, number),
      name: draft.name,
      template: draft.template ?? "none",
      studyTemplate: "",
      taxonomy: draft.taxonomy === "pannuke" ? "PanNuke" : "Sentinel node",
      colour: draft.colour ?? 0,
      owner: fakeView().viewer,
      members: [fakeView().viewer],
      createdAt: scenarioNow,
      counts: { folders: 0, slides: 0, resultSets: 0, reviewedPercent: 0 },
    };
    projects.push(project);
    return HttpResponse.json(toProject(project), { status: 201 });
  }),
];
