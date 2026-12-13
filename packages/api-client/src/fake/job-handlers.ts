import { HttpResponse, http, type RequestHandler } from "msw";
import {
  getGetModelRunDefaultsMockHandler,
  getListModelRunsMockHandler,
  getListMyJobsMockHandler,
  getListProjectModelsMockHandler,
  getStartModelRunsMockHandler,
} from "../generated/api.msw.ts";
import type {
  JobStatus,
  ModelRun,
  ModelRunDefaults,
  ModelRunDraft,
  MyJob,
  ProjectModel,
  RunStage,
} from "../generated/api.ts";
import { hiddenModelHandlers, isModelHidden } from "./hidden-models.ts";
import { fakeJobsState, updateJobsState } from "./jobs-scene.ts";
import { modelEstimateHandlers } from "./model-estimate-handlers.ts";
import { fakeOutputsOf } from "./model-outputs.ts";
import { people, projectByCode, projects } from "./scenario.ts";
import {
  batchesFor,
  defaultRunModel,
  defaultRunSlideIds,
  type JobRow,
  jobsFor,
  type ModelKey,
  modelByKey,
  models,
  type ProjectSlideRef,
  type RunBatchSeed,
  type RunSlideSeed,
  runSteps,
  type StartedPhase,
  startedRunId,
  toSlideRef,
} from "./scenario-jobs.ts";
import { isWorkerOffline, servingOf } from "./worker-outage.ts";

const projectCodeOf = (projectId: string) =>
  projects.find((project) => project.id === projectId || project.code === projectId)?.code;

export const toMyJob = (job: JobRow): MyJob => {
  const project = projectByCode(job.project);
  return {
    id: job.id,
    kind: job.kind,
    title: job.title,
    project: { id: project.id, code: project.code, name: project.name },
    status: job.status,
    error_code: null,
    detail: job.detail,
    percent: job.percent,
    minutes_left: job.minutesLeft,
    units_done: job.unitsDone,
    units_total: job.unitsTotal,
    unit: job.kind === "model-run" ? "tile" : null,
    started_by_user_id: people[job.by].id,
    slides: job.slides,
    pause: job.pause,
    wait: null,
    created_at: job.createdAt,
    finished_at: job.finishedAt,
  };
};

const settledJob = (job: MyJob): MyJob =>
  job.status === "done" || job.status === "cancelled" || job.status === "failed"
    ? job
    : { ...job, status: "done", percent: 100, minutes_left: null, finished_at: job.created_at };

export const toMyJobs = (): MyJob[] => {
  const state = fakeJobsState();
  const jobs = jobsFor(state).map(toMyJob);
  return state.settled ? jobs.map(settledJob) : jobs;
};

const stageStatus = (slide: RunSlideSeed, index: number): RunStage["status"] => {
  if (index < slide.at || slide.state === "done") return "done";
  if (index === slide.at && slide.state !== "waiting") return "running";
  return "pending";
};

const runStatus = (slide: RunSlideSeed): JobStatus =>
  slide.state === "waiting" ? "queued" : slide.state;

const actionsOf = (status: JobStatus): ModelRun["actions"] =>
  status === "paused"
    ? ["resume", "cancel"]
    : status === "done"
      ? []
      : status === "cancelled"
        ? ["retry"]
        : ["cancel"];

export function toModelRun(batch: RunBatchSeed, slide: RunSlideSeed): ModelRun {
  const project = projectByCode(batch.project);
  const model = modelByKey(batch.model);
  const status = runStatus(slide);
  return {
    id: slide.id,
    batch_id: batch.id,
    project_id: project.id,
    slide_id: slide.slideId,
    task_id: null,
    status,
    error_code: null,
    pause_reason: status === "paused" ? "server-not-answering" : null,
    scope: { kind: "slide" },
    parameters: { detector: { name: model.name, version: model.version } },
    result_set_id: null,
    started_by_user_id: people[batch.by].id,
    attempts: 1,
    created_at: batch.createdAt,
    finished_at: slide.state === "done" ? batch.finishedAt : null,
    gpu_seconds: slide.gpuSeconds ?? 0,
    cost_dollars: slide.costDollars ?? null,
    stages: runSteps.map((name, index) => {
      const units = slide.units[index];
      const stage = stageStatus(slide, index);
      return {
        name,
        status: stage,
        runs: stage === "pending" ? 0 : 1,
        units_done: units?.[0] ?? 0,
        units_total: units?.[1] ?? null,
        started_at: stage === "pending" ? null : batch.createdAt,
        finished_at: stage === "done" ? (batch.finishedAt ?? batch.createdAt) : null,
        ...(name === "Model running" && slide.keptCells !== undefined
          ? { kept_cells: slide.keptCells, dropped_cells: slide.droppedCells ?? 0 }
          : {}),
        ...(name === "Objects placed" && stage === "done" ? { objects: units?.[0] ?? 0 } : {}),
      };
    }),
    actions: actionsOf(status),
  };
}

export const toModelRuns = (projectId: string, batchId?: string | null): ModelRun[] => {
  const code = projectCodeOf(projectId);
  return batchesFor(fakeJobsState())
    .filter((batch) => batch.project === code && (!batchId || batch.id === batchId))
    .flatMap((batch) => batch.slides.map((slide) => toModelRun(batch, slide)));
};

const runById = (runId: string) => {
  for (const batch of batchesFor(fakeJobsState())) {
    const slide = batch.slides.find((item) => item.id === runId);
    if (slide) return { batch, slide };
  }
  return undefined;
};

const allRunsById = (runId: string) => {
  for (const batch of batchesFor({ ...fakeJobsState(), cancelled: [] })) {
    const slide = batch.slides.find((item) => item.id === runId);
    if (slide) return { batch, slide };
  }
  return undefined;
};

const shownModels = () => models.filter((model) => !isModelHidden(model.name));

export const toProjectModels = (): ProjectModel[] =>
  shownModels().map(
    (model): ProjectModel => ({
      id: model.id,
      name: model.name,
      version: model.version,
      title: model.title,
      description: model.description,
      makes: model.makes,
      minutes_per_slide: model.minutesPerSlide,
      measured: false,
      host: model.host,
      server: model.server,
      runs_ahead: model.runsAhead,
      queue_minutes: model.queueMinutes,
      start_minutes: 0,
      seconds_per_mm2: model.name === "pathosam-hovernext" ? 150.1 : null,
      latency_ms: isWorkerOffline(model.name) ? null : model.latencyMs,
      serving: servingOf(model.name),
      outputs: fakeOutputsOf(model.name),
      licence: model.licence ?? null,
      tissue: model.tissue ?? null,
    }),
  );

export const toModelRunDefaults = (): ModelRunDefaults => ({
  slide_ids: defaultRunSlideIds,
  model_id: (
    shownModels().find((model) => model.key === defaultRunModel) ??
    shownModels()[0] ??
    modelByKey(defaultRunModel)
  ).id,
});

const modelKeyOf = (name: string): ModelKey =>
  models.find((model) => model.name === name)?.key ?? defaultRunModel;

const keyedRuns = new Map<string, ModelRun[]>();

export function startRuns(draft: ModelRunDraft): ModelRun[] {
  const slides = draft.slide_ids
    .map(toSlideRef)
    .filter((slide): slide is ProjectSlideRef => slide !== undefined);
  const model = modelKeyOf(draft.parameters.detector?.name ?? "");
  updateJobsState((state) => ({
    ...state,
    started: { slides, model },
    phase: "running",
    cancelled: state.cancelled.filter((id) => id !== startedRunId),
  }));
  const typer = draft.parameters.typer;
  return toModelRuns(projectByCode("P07").id, startedRunId).map((run) => ({
    ...run,
    parameters: {
      ...run.parameters,
      typer: typer
        ? { name: typer.name, version: typer.version ?? run.parameters.detector.version }
        : null,
    },
  }));
}

type RunParams = { projectId: string; runId: string };

const notFound = () =>
  HttpResponse.json(
    { type: "about:blank", title: "Model run not found", status: 404, code: "not-found" },
    { status: 404, headers: { "content-type": "application/problem+json" } },
  );

const moveRunHandler = () =>
  http.post<RunParams>("*/api/projects/:projectId/model-runs/:runId/move", ({ params }) => {
    const found = runById(params.runId);
    if (found === undefined) return notFound();
    updateJobsState((state) => ({ ...state, resumed: "moved" }));
    const moved = runById(params.runId);
    return HttpResponse.json(moved ? toModelRun(moved.batch, moved.slide) : null);
  });

const cancelled = (run: ModelRun): ModelRun => ({
  ...run,
  status: "cancelled",
  actions: ["retry"],
});

export function jobHandlers(): RequestHandler[] {
  return [
    getGetModelRunDefaultsMockHandler(() => toModelRunDefaults()),
    moveRunHandler(),
    ...hiddenModelHandlers(),
    ...modelEstimateHandlers(),
    getListMyJobsMockHandler(() => toMyJobs()),
    http.post("*/api/fake/jobs-settled", () => {
      updateJobsState((state) => ({ ...state, settled: true }));
      return HttpResponse.json({ settled: true });
    }),
    http.post("*/api/fake/started-run-phase", async ({ request }) => {
      const body = (await request.json()) as { phase: StartedPhase };
      updateJobsState((state) => ({ ...state, phase: body.phase }));
      return HttpResponse.json({ phase: body.phase });
    }),
    getListModelRunsMockHandler(({ params, request }) =>
      toModelRuns(String(params.projectId), new URL(request.url).searchParams.get("batch_id")),
    ),
    http.get<RunParams>("*/api/projects/:projectId/model-runs/:runId", ({ params }) => {
      const found = runById(params.runId);
      return found ? HttpResponse.json(toModelRun(found.batch, found.slide)) : notFound();
    }),
    getListProjectModelsMockHandler(() => toProjectModels()),
    getStartModelRunsMockHandler(async ({ request }) => {
      const key = request.headers.get("Idempotency-Key");
      const earlier = key === null ? undefined : keyedRuns.get(key);
      if (earlier) return earlier;
      const runs = startRuns((await request.json()) as ModelRunDraft);
      if (key !== null) keyedRuns.set(key, runs);
      return runs;
    }),
    http.post<RunParams>("*/api/projects/:projectId/model-runs/:runId/cancel", ({ params }) => {
      const found = allRunsById(params.runId);
      if (found === undefined) return notFound();
      updateJobsState((state) => ({
        ...state,
        cancelled: state.cancelled.includes(found.batch.id)
          ? state.cancelled
          : [...state.cancelled, found.batch.id],
      }));
      return HttpResponse.json(cancelled(toModelRun(found.batch, found.slide)));
    }),
    http.post<RunParams>("*/api/projects/:projectId/model-runs/:runId/resume", ({ params }) => {
      const found = allRunsById(params.runId);
      if (found === undefined) return notFound();
      const wasCancelled = fakeJobsState().cancelled.includes(found.batch.id);
      updateJobsState((state) =>
        wasCancelled
          ? { ...state, cancelled: state.cancelled.filter((id) => id !== found.batch.id) }
          : found.slide.state === "paused"
            ? { ...state, resumed: "resumed" }
            : state,
      );
      const resumed = runById(params.runId) ?? found;
      return HttpResponse.json(toModelRun(resumed.batch, resumed.slide));
    }),
  ];
}
