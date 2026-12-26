import assert from "node:assert/strict";
import { test } from "node:test";
import type { AiLaunch, AiRunSlide } from "@parfocal/api-client";
import {
  aboutText,
  activityOf,
  computeText,
  costText,
  defaultColumns,
  eachOnce,
  exportQuery,
  formatCompute,
  foundText,
  hasFilters,
  launchFound,
  launchStatusLook,
  leadText,
  modelLabel,
  modelText,
  originText,
  paramsOf,
  readColumns,
  runsPollMs,
  runsText,
  saveColumns,
  slideName,
  slidesText,
  titleOf,
  ungroup,
} from "../src/screens/ai-runs/ai-runs-model.ts";

const slide = (changes: Partial<AiRunSlide> = {}): AiRunSlide => ({
  run_id: "r1",
  slide_id: "s1",
  name: "CA-0412",
  folder: "Batch 3",
  blinded: false,
  position: 1,
  status: "done",
  error_code: null,
  pause_reason: null,
  cells: 10,
  regions: null,
  finished_at: null,
  gpu: "L4",
  gpu_seconds: 600,
  tiles: 10,
  cost_dollars: 0.13,
  result_set_id: null,
  actions: [],
  ...changes,
});

const launch = (changes: Partial<AiLaunch> = {}): AiLaunch => ({
  id: "l1",
  name: null,
  may_rename: true,
  kind: "model-run",
  source: "parfocal",
  project_id: "p1",
  project_name: "Colon",
  model: "colon-typer",
  model_title: "Colon cell typer",
  model_version: "v1.0",
  gpus: ["L40S"],
  status: "done",
  done: 2,
  failed: 0,
  running: 0,
  started_at: "2026-12-12T14:40:00Z",
  started_by_user_id: null,
  started_by_name: null,
  on_upload: false,
  finished_at: null,
  gpu_seconds: 4320,
  tiles: 38400,
  cost_dollars: 2.34,
  external_estimate_dollars: null,
  cells: 0,
  regions: 0,
  file_name: null,
  result_set_ids: [],
  classes: [],
  tasks: [],
  slides: [slide(), slide({ position: 2 })],
  ...changes,
});

test("compute reads as minutes and hours, a lab model as tiles and an import as not run here", () => {
  assert.equal(formatCompute(4320), "1 h 12 min");
  assert.equal(formatCompute(30), "1 min");
  assert.equal(computeText(launch()), "1 h 12 min");
  assert.equal(computeText(launch({ source: "lab", tiles: 4820 })), "4,820 tiles");
  assert.equal(computeText(launch({ source: "imported", kind: "imported" })), "Not run here");
});

test("cost is blank for an import, external for a lab model and dollars for Parfocal GPUs", () => {
  assert.equal(costText(launch()), "$2.34");
  assert.equal(costText(launch({ source: "imported", cost_dollars: null })), "");
  assert.equal(costText(launch({ source: "lab" })), "External");
  assert.equal(
    costText(launch({ source: "lab", external_estimate_dollars: 2.4 })),
    "External, about $2.40",
  );
});

test("a blinded slide is named by its place and never by its name", () => {
  assert.equal(slideName(slide({ blinded: true, name: null, position: 4 }), 12), "Slide 4 of 12");
  assert.equal(slideName(slide(), 12), "CA-0412");
});

test("a failed launch counts its failed slides and a running one its progress", () => {
  assert.deepEqual(launchStatusLook(launch({ status: "failed", failed: 1 })), {
    text: "1 of 2 failed",
    tone: "warn",
  });
  assert.equal(launchStatusLook(launch({ status: "running", done: 1 })).text, "Running, 1 of 2");
});

test("filters become list parameters and the export query repeats them", () => {
  const params = paramsOf({ project: "p1", gpu: "T4", days: 30 }, new Date("2026-12-14T00:00:00Z"));
  assert.deepEqual(params.project_id, ["p1"]);
  assert.deepEqual(params.gpu, ["T4"]);
  assert.equal(params.since, "2026-11-14T00:00:00.000Z");
  assert.equal(exportQuery({ gpu: ["T4", "L4"] }), "?gpu=T4&gpu=L4");
  assert.equal(paramsOf({ days: 0 }, new Date()).since, undefined);
});

test("column choices are remembered per person and cost starts off", () => {
  const items = new Map<string, string>();
  const store = {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, value),
  };
  assert.equal(readColumns(store, "u1").cost, false);
  saveColumns(store, "u1", { ...defaultColumns, cost: true });
  assert.equal(readColumns(store, "u1").cost, true);
  assert.equal(readColumns(store, "u2").cost, false);
});

test("only filters other than the period count as filtering", () => {
  assert.equal(hasFilters({ days: 30 }), false);
  assert.equal(hasFilters({ days: 0, q: "" }), false);
  assert.equal(hasFilters({ days: 30, gpu: "L4" }), true);
  assert.equal(hasFilters({ q: "colon" }), true);
});

test("a run is headed by its model, an import by its file and the slide index by its purpose", () => {
  assert.equal(titleOf(launch()), "Colon cell typer");
  assert.equal(
    titleOf(launch({ source: "imported", file_name: "cells.geojson" })),
    "cells.geojson",
  );
  assert.equal(titleOf(launch({ kind: "view-embedding" })), "Similar slides index");
  assert.equal(aboutText(launch()), "v1.0 · Parfocal GPU · L40S");
  assert.equal(leadText(launch()), "v1.0");
  assert.equal(originText(launch(), true), "Parfocal GPU · L40S");
  assert.equal(originText(launch(), false), "");
  assert.equal(leadText(launch({ source: "imported" })), null);
  assert.equal(aboutText(launch({ source: "imported" })), "Imported file");
});

test("a named run is headed by its name and still tells its model and version", () => {
  const named = launch({ name: "Pilot round 1" });
  assert.equal(titleOf(named), "Pilot round 1");
  assert.equal(modelText(named), "Colon cell typer v1.0");
  assert.equal(aboutText(named), "Parfocal GPU · L40S");
  assert.equal(leadText(named), "Colon cell typer v1.0");
  const imported = launch({ name: "Outside", source: "imported", file_name: "cells.geojson" });
  assert.equal(titleOf(imported), "Outside");
  assert.equal(modelText(imported), "cells.geojson");
  const index = launch({ name: "May", kind: "view-embedding", model_version: null });
  assert.equal(modelText(index), "Similar slides index");
  assert.equal(modelLabel("view-embeddings"), "Similar slides index");
  assert.equal(modelLabel("instanseg"), "instanseg");
});

test("a count of zero reads as zero and a count that is not there stays blank", () => {
  assert.equal(foundText(0, null), "0 cells");
  assert.equal(foundText(null, null), "");
  assert.equal(launchFound(launch({ slides: [slide({ cells: null })] })), "");
  assert.equal(launchFound(launch({ slides: [slide({ cells: 0 })] })), "0 cells");
  assert.equal(computeText(launch({ gpu_seconds: 0 })), "Not recorded");
  assert.equal(computeText(launch({ gpu_seconds: 0, status: "queued" })), "Not yet");
});

test("ungrouped slides carry their own status, counts and no other slide's classes", () => {
  const rows = ungroup([
    launch({
      status: "failed",
      cells: 30,
      classes: [{ name: "Tumor", count: 30 }],
      slides: [slide({ status: "failed", cells: 5 }), slide({ position: 2, cells: 25 })],
    }),
  ]);
  assert.deepEqual(
    rows.map((row) => [row.status, row.cells, row.classes.length]),
    [
      ["failed", 5, 0],
      ["done", 25, 0],
    ],
  );
});

test("a stopped slide is told apart by its case and keeps GPU in capitals", () => {
  const lines = activityOf(
    launch({
      slides: [
        slide({
          status: "failed",
          error_code: "gpu-out-of-memory",
          finished_at: "2026-12-12T15:00:00Z",
          folder: "S26-04820",
          name: "A1",
        }),
      ],
    }),
  );
  assert.equal(lines.at(-1)?.text, "S26-04820 A1 stopped, out of GPU memory");
});

test("the list asks again only while a run is going", () => {
  assert.equal(runsPollMs([]), false);
  assert.equal(runsPollMs([launch({ status: "done" }), launch({ status: "paused" })]), false);
  assert.equal(runsPollMs([launch({ status: "done" }), launch({ status: "queued" })]), 10_000);
});

test("a run that moved to the next page is listed once", () => {
  const moved = launch({ id: "b" });
  assert.deepEqual(
    eachOnce([launch({ id: "a" }), moved, moved]).map((item) => item.id),
    ["a", "b"],
  );
});

test("one run and one slide read as one", () => {
  assert.deepEqual([runsText(1), runsText(2)], ["1 run", "2 runs"]);
  assert.deepEqual([slidesText(1), slidesText(2)], ["1 slide", "2 slides"]);
});

test("the Running filter also finds runs that wait for their first slide", () => {
  assert.deepEqual(paramsOf({ status: "running", days: 0 }, new Date(0)).status, [
    "running",
    "queued",
  ]);
  assert.deepEqual(paramsOf({ status: "paused", days: 0 }, new Date(0)).status, ["paused"]);
});

test("ungrouped slides have a status the list knows and only their share of the estimate", () => {
  const rows = ungroup([
    launch({
      source: "lab",
      external_estimate_dollars: 1,
      slides: [slide({ status: "cancelling" }), slide({ status: "importing" })],
    }),
  ]);
  assert.deepEqual(
    rows.map((row) => launchStatusLook(row).text),
    ["Running, 0 of 1", "Imported"],
  );
  assert.deepEqual(
    rows.map((row) => row.external_estimate_dollars),
    [0.5, 0.5],
  );
});
