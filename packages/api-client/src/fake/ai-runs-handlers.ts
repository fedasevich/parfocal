import { HttpResponse, http, type RequestHandler } from "msw";
import type {
  AiLaunch,
  AiRunNaming,
  AiRunSlide,
  AiRunsPage,
  JobControl,
  LaunchKind,
  LaunchStatus,
  ModelRunDraft,
  RunSource,
} from "../generated/api.ts";
import { people, projects, slides } from "./scenario.ts";
import { models } from "./scenario-jobs.ts";
import { fakeView } from "./view.ts";

type SlideState = {
  status: string;
  minutes: number;
  cells?: number;
  regions?: number;
  error?: string;
  blinded?: boolean;
};

type LaunchSeed = {
  id: string;
  kind: LaunchKind;
  source: RunSource;
  project: string;
  model: string;
  title: string;
  version: string | null;
  gpu: string | null;
  rate: number | null;
  startedAt: string;
  by: keyof typeof people | null;
  slides: SlideState[];
  tiles: number | null;
  estimate?: number;
  fileName?: string;
  classes?: [string, number][];
  tasks?: { id: string; name: string }[];
};

const launchId = (index: number) =>
  `00000000-0000-4000-8000-0000000a1${String(index).padStart(3, "0")}`;

const done = (minutes: number, cells?: number, regions?: number): SlideState => ({
  status: "done",
  minutes,
  ...(cells === undefined ? {} : { cells }),
  ...(regions === undefined ? {} : { regions }),
});

const seeds: LaunchSeed[] = [
  {
    id: launchId(1),
    kind: "model-run",
    source: "parfocal",
    project: "P07",
    model: "instanseg",
    title: "InstanSeg cell outlines",
    version: "v0.1.1",
    gpu: "L4",
    rate: 0.8,
    startedAt: "2026-12-14T21:02:00Z",
    by: "DH",
    slides: [
      done(9, 18204),
      done(7, 21077),
      { status: "running", minutes: 4 },
      { status: "queued", minutes: 0 },
      { status: "queued", minutes: 0 },
      { status: "queued", minutes: 0 },
    ],
    tiles: 9600,
  },
  {
    id: launchId(2),
    kind: "model-run",
    source: "parfocal",
    project: "P03",
    model: "colon-typer",
    title: "Colon cell typer",
    version: "v1.0",
    gpu: "L40S",
    rate: 1.95,
    startedAt: "2026-12-12T14:40:00Z",
    by: "DH",
    slides: [
      { status: "failed", minutes: 2, cells: 6130, error: "gpu-out-of-memory" },
      done(6, 22204),
      done(7, 25077),
      { ...done(5, 19940), blinded: true },
      done(6, 21500),
    ],
    tiles: 38400,
    classes: [
      ["Tumor", 40212],
      ["Stroma", 29106],
      ["Lymphocyte", 17894],
      ["Other", 7639],
    ],
    tasks: [{ id: "00000000-0000-4000-8000-0000000b0001", name: "Colon atlas review, round 2" }],
  },
  {
    id: launchId(3),
    kind: "model-run",
    source: "parfocal",
    project: "P03",
    model: "kather-resnet18",
    title: "Kather colorectal tissue types",
    version: "v1",
    gpu: "T4",
    rate: 0.59,
    startedAt: "2026-12-12T13:58:00Z",
    by: "DH",
    slides: [done(12, undefined, 1200), done(14, undefined, 1110)],
    tiles: 8800,
  },
  {
    id: launchId(4),
    kind: "tumor-map",
    source: "parfocal",
    project: "P07",
    model: "camelyon-tumor",
    title: "Tumor map",
    version: "v1.0",
    gpu: "L4",
    rate: 0.8,
    startedAt: "2026-12-10T09:15:00Z",
    by: null,
    slides: [done(11, undefined, 21), done(11, undefined, 20)],
    tiles: 4200,
  },
  {
    id: launchId(5),
    kind: "model-run",
    source: "lab",
    project: "P07",
    model: "node-classifier",
    title: "Node classifier",
    version: "v3",
    gpu: null,
    rate: null,
    startedAt: "2026-12-09T16:30:00Z",
    by: "DH",
    slides: [done(0, undefined, 9), done(0, undefined, 8)],
    tiles: 4820,
    estimate: 0.4,
  },
  {
    id: launchId(6),
    kind: "imported",
    source: "imported",
    project: "P07",
    model: "breast_cells_v2.geojson",
    title: "breast_cells_v2.geojson",
    version: null,
    gpu: null,
    rate: null,
    startedAt: "2026-12-08T11:05:00Z",
    by: "DH",
    slides: [{ status: "imported", minutes: 0, cells: 9412 }],
    tiles: null,
    fileName: "breast_cells_v2.geojson",
  },
  {
    id: launchId(7),
    kind: "view-embedding",
    source: "parfocal",
    project: "P03",
    model: "view-embeddings",
    title: "Similar slides index",
    version: null,
    gpu: "L4",
    rate: 0.8,
    startedAt: "2026-12-06T18:12:00Z",
    by: null,
    slides: [done(4), done(5)],
    tiles: null,
  },
];

const storageKey = "parfocal.fake.ai-run-names";

type Started = { id: string; projectId: string; name: string; draft: ModelRunDraft };
type Kept = { names: [string, string][]; started: Started[] };

function remembered(): Kept {
  try {
    const raw = globalThis.sessionStorage?.getItem(storageKey);
    if (raw) return JSON.parse(raw) as Kept;
  } catch {
    return { names: [], started: [] };
  }
  return { names: [], started: [] };
}

const kept = remembered();
const names = new Map(kept.names);
const started = kept.started;

function remember() {
  try {
    globalThis.sessionStorage?.setItem(storageKey, JSON.stringify({ names: [...names], started }));
  } catch {
    return;
  }
}

function seedOf(run: Started): LaunchSeed {
  const model = models.find((item) => item.name === run.draft.parameters.detector?.name);
  return {
    id: run.id,
    kind: "model-run",
    source: model?.host === "lab" ? "lab" : "parfocal",
    project: projects.find((item) => item.id === run.projectId)?.code ?? "P07",
    model: model?.name ?? "model",
    title: model?.title ?? "Model",
    version: model?.version ?? null,
    gpu: null,
    rate: null,
    startedAt: "2026-12-14T21:30:00Z",
    by: "DH",
    slides: run.draft.slide_ids.map(() => ({ status: "queued", minutes: 0 })),
    tiles: null,
  };
}

const everyLaunch = () => [...started.map(seedOf), ...seeds].map(launchOf);

const minute = 60_000;

const controlsFor = (status: string): JobControl[] => {
  if (status === "failed") return ["retry"];
  if (status === "paused") return ["resume", "cancel"];
  if (status === "running" || status === "queued") return ["cancel"];
  return [];
};

function launchStatus(states: string[]): LaunchStatus {
  if (states.includes("running")) return "running";
  if (states.includes("queued")) return "queued";
  if (states.includes("paused")) return "paused";
  if (states.includes("failed")) return "failed";
  if (states.every((state) => state === "imported")) return "imported";
  if (states.every((state) => state === "cancelled")) return "cancelled";
  return "done";
}

function launchOf(seed: LaunchSeed): AiLaunch {
  const project = projects.find((item) => item.code === seed.project) ?? projects[0];
  const own = slides.filter((slide) => slide.project === seed.project);
  const pool = [
    ...own.filter((slide) => slide.state === "ready"),
    ...own.filter((slide) => slide.state !== "ready"),
  ];
  const started = Date.parse(seed.startedAt);
  const priced = seed.source === "parfocal" && seed.rate !== null;
  const rows: AiRunSlide[] = seed.slides.map((state, index) => {
    const slide = pool[index % pool.length] ?? slides[0];
    const seconds = state.minutes * 60;
    const finished = state.status === "done" || state.status === "failed";
    return {
      run_id:
        seed.kind === "imported"
          ? null
          : `${seed.id.slice(0, -4)}${String(index).padStart(4, "0")}`,
      slide_id: slide?.id ?? "",
      name: state.blinded ? null : (slide?.label ?? null),
      folder: state.blinded ? null : (slide?.folderName ?? null),
      blinded: state.blinded === true,
      position: index + 1,
      status: state.status,
      error_code: state.error ?? null,
      pause_reason: null,
      cells: state.cells ?? null,
      regions: state.regions ?? null,
      finished_at: finished ? new Date(started + (index + 1) * 7 * minute).toISOString() : null,
      gpu: seed.gpu,
      gpu_seconds: seconds,
      tiles: seed.tiles === null ? null : Math.round(seed.tiles / seed.slides.length),
      cost_dollars:
        priced && seconds > 0
          ? Math.round(((seconds * (seed.rate ?? 0)) / 3600) * 1e4) / 1e4
          : null,
      result_set_id:
        state.status === "done" || state.status === "imported"
          ? `${seed.id.slice(0, -4)}r${String(index).padStart(3, "0")}`
          : null,
      actions: seed.kind === "imported" ? [] : controlsFor(state.status),
    };
  });
  const seconds = rows.reduce((sum, row) => sum + row.gpu_seconds, 0);
  const finishedAt = rows
    .map((row) => row.finished_at)
    .filter((value) => value !== null)
    .sort()
    .at(-1);
  const person = seed.by === null ? null : people[seed.by];
  return {
    id: seed.id,
    name: names.get(seed.id) ?? null,
    may_rename: fakeView().viewer === "DH",
    kind: seed.kind,
    source: seed.source,
    project_id: project?.id ?? "",
    project_name: project?.name ?? "",
    model: seed.model,
    model_title: seed.title,
    model_version: seed.version,
    gpus: seed.gpu ? [seed.gpu] : [],
    status: launchStatus(rows.map((row) => row.status)),
    done: rows.filter((row) => row.status === "done" || row.status === "imported").length,
    failed: rows.filter((row) => row.status === "failed").length,
    running: rows.filter((row) => row.status === "running" || row.status === "queued").length,
    started_at: seed.startedAt,
    started_by_user_id: person?.id ?? null,
    started_by_name: person?.name ?? null,
    on_upload: seed.kind === "view-embedding",
    finished_at: finishedAt ?? null,
    gpu_seconds: seconds,
    tiles: seed.tiles,
    cost_dollars: priced ? Math.round(((seconds * (seed.rate ?? 0)) / 3600) * 1e4) / 1e4 : null,
    external_estimate_dollars:
      seed.estimate === undefined ? null : Math.round(seed.estimate * rows.length * 100) / 100,
    cells: rows.reduce((sum, row) => sum + (row.cells ?? 0), 0),
    regions: rows.reduce((sum, row) => sum + (row.regions ?? 0), 0),
    file_name: seed.fileName ?? null,
    result_set_ids: rows.flatMap((row) => (row.result_set_id ? [row.result_set_id] : [])),
    classes: (seed.classes ?? []).map(([name, count]) => ({ name, count })),
    tasks: seed.tasks ?? [],
    slides: rows,
  };
}

const sum = (values: (number | null)[]) => {
  const known = values.filter((value): value is number => value !== null);
  return known.length > 0 ? Math.round(known.reduce((a, b) => a + b, 0) * 1e4) / 1e4 : null;
};

function filtered(url: URL): AiLaunch[] {
  const all = everyLaunch();
  const list = (key: string) => url.searchParams.getAll(key);
  const keep = (key: string, value: string | string[]) => {
    const wanted = list(key);
    const values = Array.isArray(value) ? value : [value];
    return wanted.length === 0 || values.some((item) => wanted.includes(item));
  };
  const needle = url.searchParams.get("q")?.toLowerCase() ?? "";
  const folder = url.searchParams.get("folder");
  const slide = url.searchParams.get("slide_id");
  return all.filter(
    (launch) =>
      keep("project_id", launch.project_id) &&
      keep("model", launch.model) &&
      keep("status", launch.status) &&
      keep("started_by", launch.started_by_user_id ?? "") &&
      keep("source", launch.source) &&
      keep("launch_id", launch.id) &&
      keep("gpu", launch.gpus) &&
      (!folder || launch.slides.some((row) => row.folder === folder)) &&
      (!slide || launch.slides.some((row) => row.slide_id === slide)) &&
      (!needle ||
        [
          launch.name ?? "",
          launch.model_title,
          launch.project_name,
          ...launch.slides.map((row) => row.name ?? ""),
        ]
          .join(" ")
          .toLowerCase()
          .includes(needle)),
  );
}

function pageOf(url: URL): AiRunsPage {
  const all = everyLaunch();
  const launches = filtered(url);
  const offset = Number(url.searchParams.get("offset") ?? 0);
  const limit = Number(url.searchParams.get("limit") ?? 25);
  const peopleSeen = new Map(
    all.flatMap((launch) =>
      launch.started_by_user_id && launch.started_by_name
        ? [[launch.started_by_user_id, launch.started_by_name] as const]
        : [],
    ),
  );
  return {
    launches: launches.slice(offset, offset + limit),
    totals: {
      launches: launches.length,
      slides: launches.reduce((total, launch) => total + launch.slides.length, 0),
      gpu_seconds: launches.reduce((total, launch) => total + launch.gpu_seconds, 0),
      cost_dollars: sum(launches.map((launch) => launch.cost_dollars)),
      external_estimate_dollars: sum(launches.map((launch) => launch.external_estimate_dollars)),
    },
    options: {
      models: [...new Set(all.filter((l) => l.kind !== "imported").map((l) => l.model))].sort(),
      gpus: [...new Set(all.flatMap((launch) => launch.gpus))].sort(),
      people: [...peopleSeen].map(([id, name]) => ({ id, name })),
      folders: [
        ...new Set(all.flatMap((l) => l.slides.flatMap((row) => (row.folder ? [row.folder] : [])))),
      ].sort(),
    },
    next_offset: offset + limit < launches.length ? offset + limit : null,
    visible_projects_only: true,
  };
}

function csvOf(launches: AiLaunch[]): string {
  const header = "launch_id,name,project,model,version,source,slide,gpu,gpu_seconds,cost_usd";
  const quote = (value: string) => `"${value.replaceAll('"', '""')}"`;
  const lines = launches.flatMap((launch) =>
    launch.slides.map((row) =>
      [
        launch.id,
        quote(launch.name ?? ""),
        quote(launch.project_name),
        quote(launch.model_title),
        launch.model_version ?? "",
        launch.source,
        quote(row.name ?? `Slide ${row.position} of ${launch.slides.length}`),
        row.gpu ?? "",
        row.gpu_seconds,
        row.cost_dollars === null ? "" : row.cost_dollars.toFixed(4),
      ].join(","),
    ),
  );
  return [header, ...lines].join("\n");
}

export function aiRunsHandlers(): RequestHandler[] {
  return [
    http.post<{ projectId: string }>(
      "*/api/projects/:projectId/model-runs",
      async ({ params, request }) => {
        const draft = (await request.clone().json()) as ModelRunDraft;
        const name = draft.name?.trim();
        if (!name) return undefined;
        const id = launchId(900 + started.length);
        started.unshift({ id, projectId: params.projectId, name, draft });
        names.set(id, name);
        remember();
        return undefined;
      },
    ),
    http.put<{ launchId: string }>("*/api/ai-runs/:launchId/name", async ({ params, request }) => {
      const body = (await request.json()) as AiRunNaming;
      const name = body.name?.trim();
      if (name) names.set(params.launchId, name);
      else names.delete(params.launchId);
      remember();
      const launch = everyLaunch().find((item) => item.id === params.launchId);
      return launch
        ? HttpResponse.json(launch)
        : HttpResponse.json(
            { type: "about:blank", title: "AI run not found", status: 404, code: "not-found" },
            { status: 404 },
          );
    }),
    http.get("*/api/ai-runs/export", ({ request }) =>
      HttpResponse.text(csvOf(filtered(new URL(request.url))), {
        headers: {
          "Content-Type": "text/csv",
          "Content-Disposition": 'attachment; filename="ai-runs.csv"',
        },
      }),
    ),
    http.get("*/api/ai-runs", ({ request }) => HttpResponse.json(pageOf(new URL(request.url)))),
    http.put("*/api/tenant/models/:modelId/estimate", async ({ params, request }) => {
      const body = (await request.json()) as { usd_per_slide: number | null };
      return HttpResponse.json({ id: params.modelId, estimate_usd_per_slide: body.usd_per_slide });
    }),
  ];
}
