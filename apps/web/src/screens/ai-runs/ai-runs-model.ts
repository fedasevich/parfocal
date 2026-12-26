import type { AiLaunch, AiRunSlide, ListAiRunsParams } from "@parfocal/api-client";
import { formatClock, formatDayMonth } from "../format.ts";

export type AiRunFilters = {
  q?: string | undefined;
  project?: string | undefined;
  model?: string | undefined;
  status?: string | undefined;
  by?: string | undefined;
  folder?: string | undefined;
  source?: string | undefined;
  gpu?: string | undefined;
  days?: number | undefined;
};

export const hasFilters = (filters: AiRunFilters): boolean =>
  Object.entries(filters).some(
    ([key, value]) => key !== "days" && value !== undefined && value !== "",
  );

export type AiRunColumns = {
  sourceAndGpu: boolean;
  compute: boolean;
  cost: boolean;
  grouped: boolean;
};

export const defaultColumns: AiRunColumns = {
  sourceAndGpu: true,
  compute: true,
  cost: false,
  grouped: true,
};

export const DEFAULT_DAYS = 30;
const DAY_MS = 86_400_000;

export function paramsOf(filters: AiRunFilters, now: Date): ListAiRunsParams {
  const days = filters.days ?? DEFAULT_DAYS;
  const params: ListAiRunsParams = {};
  if (days > 0) params.since = new Date(now.getTime() - days * DAY_MS).toISOString();
  if (filters.q?.trim()) params.q = filters.q.trim();
  if (filters.project) params.project_id = [filters.project];
  if (filters.model) params.model = [filters.model];
  if (filters.status)
    params.status =
      filters.status === "running"
        ? ["running", "queued"]
        : [filters.status as NonNullable<ListAiRunsParams["status"]>[0]];
  if (filters.by) params.started_by = [filters.by];
  if (filters.folder) params.folder = filters.folder;
  if (filters.source)
    params.source = [filters.source as NonNullable<ListAiRunsParams["source"]>[0]];
  if (filters.gpu) params.gpu = [filters.gpu];
  return params;
}

export function exportQuery(params: ListAiRunsParams): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null) continue;
    for (const item of Array.isArray(value) ? value : [value]) search.append(key, String(item));
  }
  const text = search.toString();
  return text ? `?${text}` : "";
}

export function formatCompute(seconds: number): string {
  if (seconds <= 0) return "0 min";
  const minutes = Math.max(1, Math.round(seconds / 60));
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) return `${minutes} min`;
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`;
}

export function formatDollars(value: number | null): string {
  if (value === null) return "";
  return value < 0.01 ? "<$0.01" : `$${value.toFixed(2)}`;
}

export const formatCount = (value: number) => value.toLocaleString("en-GB");

export function computeText(launch: AiLaunch): string {
  if (launch.source === "imported") return "Not run here";
  if (launch.source === "lab")
    return launch.tiles === null ? "External" : `${formatCount(launch.tiles)} tiles`;
  if (launch.gpu_seconds > 0) return formatCompute(launch.gpu_seconds);
  return isGoing(launch) ? "Not yet" : "Not recorded";
}

export function costText(launch: AiLaunch): string {
  if (launch.source === "imported") return "";
  if (launch.source === "lab")
    return launch.external_estimate_dollars === null
      ? "External"
      : `External, about ${formatDollars(launch.external_estimate_dollars)}`;
  return formatDollars(launch.cost_dollars);
}

export function sourceText(launch: AiLaunch): string {
  if (launch.source === "imported") return "Imported file";
  if (launch.source === "lab") return "Lab model";
  return "Parfocal GPU";
}

export const RUN_NAME_MAX = 120;

const INDEX_TITLE = "Similar slides index";

export const modelLabel = (model: string): string =>
  model === "view-embeddings" ? INDEX_TITLE : model;

export const modelTitleOf = (launch: AiLaunch): string => {
  if (launch.kind === "view-embedding") return INDEX_TITLE;
  return (launch.source === "imported" ? launch.file_name : null) ?? launch.model_title;
};

export const titleOf = (launch: AiLaunch): string => launch.name ?? modelTitleOf(launch);

export const modelText = (launch: AiLaunch): string =>
  [modelTitleOf(launch), launch.source === "imported" ? null : launch.model_version]
    .filter(Boolean)
    .join(" ");

export const runsText = (count: number) => `${count} ${count === 1 ? "run" : "runs"}`;

export const slidesText = (count: number) => `${count} ${count === 1 ? "slide" : "slides"}`;

export function leadText(launch: AiLaunch): string | null {
  if (launch.name !== null) return modelText(launch);
  if (launch.source === "imported" || launch.kind === "view-embedding") return null;
  return launch.model_version;
}

export function originText(launch: AiLaunch, withOrigin: boolean): string {
  if (launch.source === "imported") return "Imported file";
  const what = launch.kind === "view-embedding" ? "For search and similar slides" : null;
  const origin = withOrigin ? [sourceText(launch), ...launch.gpus] : [];
  return [what, ...origin].filter(Boolean).join(" · ");
}

export function aboutText(launch: AiLaunch): string {
  const version = launch.name === null ? leadText(launch) : null;
  return [version, originText(launch, true)].filter(Boolean).join(" · ");
}

export function slideName(slide: AiRunSlide, total: number): string {
  return slide.blinded || slide.name === null ? `Slide ${slide.position} of ${total}` : slide.name;
}

export type StatusLook = { text: string; tone: "running" | "done" | "failed" | "muted" };

export type RunStatusLook = { text: string; tone: "accent" | "ok" | "warn" | "neutral" };

export const isGoing = (launch: AiLaunch) =>
  launch.status === "running" || launch.status === "queued";

export const goingPollMs = 10_000;

export const runsPollMs = (launches: readonly AiLaunch[]): number | false =>
  launches.some(isGoing) ? goingPollMs : false;

export function eachOnce(launches: readonly AiLaunch[]): AiLaunch[] {
  const seen = new Set<string>();
  return launches.filter((launch) => !seen.has(launch.id) && seen.add(launch.id));
}

export function launchStatusLook(launch: AiLaunch): RunStatusLook {
  const total = launch.slides.length;
  switch (launch.status) {
    case "running":
    case "queued":
      return { text: `Running, ${launch.done} of ${total}`, tone: "accent" };
    case "paused":
      return { text: "Paused", tone: "neutral" };
    case "failed":
      return { text: total === 1 ? "Failed" : `${launch.failed} of ${total} failed`, tone: "warn" };
    case "cancelled":
      return { text: "Canceled", tone: "neutral" };
    case "imported":
      return { text: "Imported", tone: "neutral" };
    case "done":
      return { text: "Done", tone: "ok" };
  }
}

export function startedText(iso: string, at: Date): string {
  const when = new Date(iso);
  const sameDay = when.toDateString() === at.toDateString();
  return sameDay ? `Today ${formatClock(when)}` : `${formatDayMonth(when)} ${formatClock(when)}`;
}

export function foundText(cells: number | null, regions: number | null): string {
  if (cells) return `${formatCount(cells)} cells`;
  if (regions) return `${formatCount(regions)} regions`;
  if (cells === 0) return "0 cells";
  if (regions === 0) return "0 regions";
  return "";
}

export function launchFound(launch: AiLaunch): string {
  const total = (key: "cells" | "regions") =>
    launch[key] || (launch.slides.some((slide) => slide[key] === 0) ? 0 : null);
  return foundText(total("cells"), total("regions"));
}

export const hasResults = (launch: AiLaunch) =>
  launch.kind !== "view-embedding" && launch.result_set_ids.length > 0;

const launchStatuses: Record<string, AiLaunch["status"]> = {
  queued: "queued",
  running: "running",
  cancelling: "running",
  paused: "paused",
  failed: "failed",
  cancelled: "cancelled",
  done: "done",
};

const shareOf = (total: number | null, count: number) => (total === null ? null : total / count);

export const ungroup = (launches: AiLaunch[]): AiLaunch[] =>
  launches.flatMap((launch) =>
    launch.slides.length <= 1
      ? [launch]
      : launch.slides.map((slide) => ({
          ...launch,
          slides: [{ ...slide, position: 1 }],
          status: launchStatuses[slide.status] ?? "imported",
          done: slide.status === "done" ? 1 : 0,
          failed: slide.status === "failed" ? 1 : 0,
          finished_at: slide.finished_at,
          gpus: slide.gpu ? [slide.gpu] : [],
          gpu_seconds: slide.gpu_seconds,
          tiles: slide.tiles,
          cost_dollars: slide.cost_dollars,
          external_estimate_dollars: shareOf(
            launch.external_estimate_dollars,
            launch.slides.length,
          ),
          cells: slide.cells ?? 0,
          regions: slide.regions ?? 0,
          classes: [],
          result_set_ids: slide.result_set_id ? [slide.result_set_id] : [],
        })),
  );

const errorTexts: Record<string, string> = {
  "gpu-out-of-memory": "Out of GPU memory",
  "worker-lost": "The worker stopped three times",
  "slide-unreadable": "The slide could not be read",
};

export function failureText(slide: AiRunSlide): string {
  if (slide.status === "paused") return "Paused";
  if (slide.status !== "failed") return "";
  return errorTexts[slide.error_code ?? ""] ?? "Failed";
}

export function slideStatusLook(slide: AiRunSlide): StatusLook {
  if (slide.status === "failed") return { text: failureText(slide), tone: "failed" };
  if (slide.status === "running" || slide.status === "queued")
    return { text: slide.status === "running" ? "Running" : "Queued", tone: "running" };
  if (slide.status === "done") return { text: "Done", tone: "done" };
  if (slide.status === "imported") return { text: "Imported", tone: "muted" };
  if (slide.status === "cancelled") return { text: "Canceled", tone: "muted" };
  return { text: slide.status === "paused" ? "Paused" : slide.status, tone: "muted" };
}

export const retryable = (launch: AiLaunch) =>
  launch.slides.filter((slide) => slide.actions.includes("retry") && slide.run_id !== null);

export const canRunAgain = (launch: AiLaunch) =>
  launch.kind === "model-run" && launch.source !== "imported";

export function metaLine(
  totals: { launches: number; slides: number; gpu_seconds: number },
  days: number,
) {
  const period = days > 0 ? `in the last ${days} days` : "in all time";
  return `${runsText(totals.launches)} · ${slidesText(totals.slides)} · ${formatCompute(
    totals.gpu_seconds,
  )} of compute ${period}`;
}

export type ColumnStore = Pick<Storage, "getItem" | "setItem">;

export const columnsKey = (userId: string) => `parfocal.ai-runs.columns.${userId}`;

export function readColumns(store: ColumnStore | undefined, userId: string): AiRunColumns {
  try {
    const saved = store?.getItem(columnsKey(userId));
    if (!saved) return defaultColumns;
    const parsed = JSON.parse(saved) as Partial<AiRunColumns>;
    return {
      sourceAndGpu: parsed.sourceAndGpu ?? defaultColumns.sourceAndGpu,
      compute: parsed.compute ?? defaultColumns.compute,
      cost: parsed.cost ?? defaultColumns.cost,
      grouped: parsed.grouped ?? defaultColumns.grouped,
    };
  } catch {
    return defaultColumns;
  }
}

export function saveColumns(store: ColumnStore | undefined, userId: string, columns: AiRunColumns) {
  try {
    store?.setItem(columnsKey(userId), JSON.stringify(columns));
  } catch {
    return;
  }
}

const midSentence = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);

export function activityOf(launch: AiLaunch): { at: string; text: string }[] {
  const total = launch.slides.length;
  const who = launch.on_upload ? "On upload, Parfocal" : (launch.started_by_name ?? "Someone");
  const did = launch.source === "imported" ? "imported results for" : "started the run on";
  const lines = [{ at: launch.started_at, text: `${who} ${did} ${slidesText(total)}` }];
  for (const slide of launch.slides) {
    if (slide.status === "failed" && slide.finished_at)
      lines.push({
        at: slide.finished_at,
        text: `${[slide.folder, slideName(slide, total)].filter(Boolean).join(" ")} stopped, ${midSentence(failureText(slide))}`,
      });
  }
  if (launch.finished_at && launch.done > 0)
    lines.push({
      at: launch.finished_at,
      text: `${slidesText(launch.done)} finished`,
    });
  return lines.sort((a, b) => a.at.localeCompare(b.at));
}
