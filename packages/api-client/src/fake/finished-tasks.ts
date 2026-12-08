import { HttpResponse, http, type RequestHandler } from "msw";
import type { FinishedTask } from "../generated/api.ts";
import { type PersonKey, projectByCode } from "./scenario.ts";
import { fakeView } from "./view.ts";
import { inScenarioWorkspace } from "./workspace-scene.ts";

type Seed = {
  number: number;
  name: string;
  project: `P${number}`;
  slides: number;
  finishedAt: string;
  signedOff: boolean;
  decisions: [number, number, number];
};

const seeds: Seed[] = [
  {
    number: 41,
    name: "Margin check, batch 6",
    project: "P07",
    slides: 4,
    finishedAt: "2026-11-27T14:20:00Z",
    signedOff: true,
    decisions: [31, 4, 2],
  },
  {
    number: 39,
    name: "Node triage, week 47",
    project: "P07",
    slides: 12,
    finishedAt: "2026-11-24T09:05:00Z",
    signedOff: false,
    decisions: [88, 11, 6],
  },
  {
    number: 36,
    name: "Margin check, batch 5",
    project: "P07",
    slides: 4,
    finishedAt: "2026-11-19T16:40:00Z",
    signedOff: true,
    decisions: [27, 3, 1],
  },
  {
    number: 33,
    name: "Hotspot review, round 2",
    project: "P07",
    slides: 8,
    finishedAt: "2026-11-12T11:15:00Z",
    signedOff: true,
    decisions: [52, 9, 5],
  },
  {
    number: 30,
    name: "Hotspot review, round 1",
    project: "P07",
    slides: 8,
    finishedAt: "2026-11-05T08:30:00Z",
    signedOff: true,
    decisions: [47, 12, 8],
  },
  {
    number: 27,
    name: "Calibration set",
    project: "P07",
    slides: 6,
    finishedAt: "2026-10-29T13:00:00Z",
    signedOff: false,
    decisions: [35, 6, 3],
  },
  {
    number: 24,
    name: "Pilot slides",
    project: "P07",
    slides: 3,
    finishedAt: "2026-10-21T10:10:00Z",
    signedOff: true,
    decisions: [18, 2, 0],
  },
];

const finishedBy: Partial<Record<PersonKey, Seed[]>> = { LM: seeds };

const idOf = (number: number) => `00000000-0000-4000-8009-${String(number).padStart(12, "0")}`;

const toFinishedTask = (seed: Seed): FinishedTask => {
  const project = projectByCode(seed.project);
  const [agree, disagree, unsure] = seed.decisions;
  return {
    id: idOf(seed.number),
    code: `RT-${seed.number}`,
    name: seed.name,
    project: { id: project.id, code: project.code, name: project.name },
    slides: seed.slides,
    finished_at: seed.finishedAt,
    signed_off: seed.signedOff,
    decisions: { agree, disagree, unsure },
  };
};

const finishedTasksOf = (viewer: PersonKey): FinishedTask[] =>
  (finishedBy[viewer] ?? []).map(toFinishedTask);

export function finishedTaskHandlers(): RequestHandler[] {
  return [
    http.get("*/api/me/finished-tasks", ({ request }) => {
      const params = new URL(request.url).searchParams;
      const limit = Number(params.get("limit") ?? 5);
      const start = Number(params.get("cursor") ?? 0);
      const all = inScenarioWorkspace() ? finishedTasksOf(fakeView().viewer) : [];
      const tasks = all.slice(start, start + limit);
      const next = start + limit;
      return HttpResponse.json({
        tasks,
        total: all.length,
        next_cursor: next < all.length ? String(next) : null,
      });
    }),
  ];
}
