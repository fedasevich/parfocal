import assert from "node:assert/strict";
import { test } from "node:test";
import type { ProjectModel } from "@parfocal/api-client";
import {
  areaBlockers,
  cellModels,
  colonTypers,
  newSetsText,
  outputBlockers,
  plannedRuns,
  qualityModels,
  startingPicks,
  suitsText,
  takesTumorAreas,
  tissueModels,
  toggled,
  tooManySlides,
  tumorModels,
} from "../src/screens/jobs/run-outputs.ts";

const model = (patch: Partial<ProjectModel>): ProjectModel => ({
  id: "sam",
  name: "pathosam-hovernext",
  version: "v1.2",
  title: "PathoSAM + HoVer-NeXt",
  description: "Every nucleus outlined and typed",
  host: "parfocal",
  serving: "ready",
  makes: ["cells"],
  minutes_per_slide: 17,
  queue_minutes: 0,
  start_minutes: 0,
  runs_ahead: 0,
  server: "Parfocal GPU",
  latency_ms: null,
  measured: false,
  outputs: [
    { output: "cell-outlines", measured: "97.5% match", data: "CMU-1", result: null },
    { output: "cell-types", measured: "83.0% typed right", data: "PanNuke", result: null },
  ],
  ...patch,
});

const sam = model({});
const cam = model({
  id: "cam",
  name: "camelyon-tumor",
  version: "v1.0",
  title: "CAMELYON tumor model",
  makes: ["regions", "heatmap"],
  outputs: [{ output: "tumor-regions", measured: null, data: null, result: null }],
});
const lab = model({ id: "lab", name: "lab-fork", host: "lab", outputs: [] });
const unserved = model({ id: "hov", name: "hovernet", serving: "not-served" });

test("each output lists the served models that make it, lab models by what they make", () => {
  const models = [cam, sam, lab, unserved];
  assert.deepEqual(
    tumorModels(models).map((item) => item.id),
    ["cam"],
  );
  assert.deepEqual(
    cellModels(models).map((item) => item.id),
    ["sam", "lab"],
  );
});

test("the starting model ticks what it makes", () => {
  assert.deepEqual(startingPicks(sam), {
    tumor: false,
    outlines: true,
    types: true,
    tissue: false,
    quality: false,
  });
  assert.deepEqual(startingPicks(cam), {
    tumor: true,
    outlines: false,
    types: false,
    tissue: false,
    quality: false,
  });
  assert.deepEqual(startingPicks(lab), {
    tumor: false,
    outlines: true,
    types: false,
    tissue: false,
    quality: false,
  });
});

test("ticking cell types ticks cell outlines, and unticking outlines unticks types", () => {
  const none = { tumor: false, outlines: false, types: false, tissue: false, quality: false };
  assert.deepEqual(toggled(none, "types", true), {
    tumor: false,
    outlines: true,
    types: true,
    tissue: false,
    quality: false,
  });
  assert.deepEqual(toggled({ ...none, outlines: true, types: true }, "outlines", false), none);
  assert.deepEqual(toggled({ ...none, outlines: true, types: true }, "types", false), {
    ...none,
    outlines: true,
  });
});

test("outlines alone sends typer null and a typed run sends the model as its typer", () => {
  const outlines = plannedRuns(
    ["s1"],
    { tumor: false, outlines: true, types: false, tissue: false, quality: false },
    cam,
    sam,
  );
  assert.deepEqual(outlines[0]?.draft.parameters, {
    detector: { name: "pathosam-hovernext", version: "v1.2" },
    typer: null,
  });
  const typed = plannedRuns(
    ["s1"],
    { tumor: false, outlines: true, types: true, tissue: false, quality: false },
    cam,
    sam,
  );
  assert.deepEqual(typed[0]?.draft.parameters.typer, {
    name: "pathosam-hovernext",
    version: "v1.2",
  });
  assert.equal(typed[0]?.what, "Cell outlines and types");
});

test("tumor and cells are two jobs", () => {
  const both = plannedRuns(
    ["s1", "s2"],
    { tumor: true, outlines: true, types: true, tissue: false, quality: false },
    cam,
    sam,
  );
  assert.deepEqual(
    both.map((item) => [item.what, item.draft.parameters.detector?.name, item.draft.slide_ids]),
    [
      ["Tumor regions", "camelyon-tumor", ["s1", "s2"]],
      ["Cell outlines and types", "pathosam-hovernext", ["s1", "s2"]],
    ],
  );
});

test("a lab model's cells go untyped even with types ticked", () => {
  const runs = plannedRuns(
    ["s1"],
    { tumor: false, outlines: true, types: true, tissue: false, quality: false },
    undefined,
    lab,
  );
  assert.equal(runs[0]?.draft.parameters.typer, null);
  assert.equal(runs[0]?.what, "Cell outlines");
});

test("InstanSeg is a second served model for cell outlines and runs untyped", () => {
  const instanseg = model({
    id: "ins",
    name: "instanseg",
    version: "v0.1.1",
    title: "InstanSeg",
    outputs: [{ output: "cell-outlines", measured: "PQ 0.440", data: "CryoNuSeg", result: null }],
  });
  assert.deepEqual(
    cellModels([cam, sam, instanseg, unserved]).map((item) => item.id),
    ["sam", "ins"],
  );
  assert.deepEqual(startingPicks(instanseg), {
    tumor: false,
    outlines: true,
    types: false,
    tissue: false,
    quality: false,
  });
  const runs = plannedRuns(
    ["s1"],
    { tumor: false, outlines: true, types: true, tissue: false, quality: false },
    cam,
    instanseg,
  );
  assert.deepEqual(runs[0]?.draft.parameters, {
    detector: { name: "instanseg", version: "v0.1.1" },
    typer: null,
  });
  assert.equal(runs[0]?.what, "Cell outlines");
});

test("each output gives one short line on what its model suits, never a measured number", () => {
  const instanseg = model({ id: "ins", name: "instanseg", description: "Outlined, untyped" });
  assert.equal(suitsText(sam, "cell-outlines"), "Best quality, outlines and types every nucleus");
  assert.equal(suitsText(instanseg, "cell-outlines"), "Fast, outlines only, no types");
  assert.equal(
    suitsText(cam, "tumor-regions"),
    "Finds tumor in lymph node slides, not tried on other tissue",
  );
  assert.equal(suitsText(lab, "cell-outlines"), lab.description);
  assert.equal(suitsText(undefined, "cell-outlines"), "");
});

test("nothing ticked or an unserved pick blocks the run", () => {
  const none = { tumor: false, outlines: false, types: false, tissue: false, quality: false };
  assert.deepEqual(
    outputBlockers(1, none, cam, sam).map((item) => item.text),
    ["Pick what to make."],
  );
  const offline = model({ serving: "not-served", title: "CAMELYON tumor model" });
  assert.deepEqual(
    outputBlockers(0, { ...none, tumor: true, outlines: true }, offline, sam).map(
      (item) => item.text,
    ),
    ["Pick at least one slide.", "CAMELYON tumor model has no worker yet. Pick another model."],
  );
});

test("cells on tumor areas ask for each slide's tumor map and the tumor run stays whole slide", () => {
  const picks = { tumor: true, outlines: true, types: false, tissue: false, quality: false };
  const runs = plannedRuns(["s1", "s2"], picks, cam, sam, "tumor-areas");
  assert.deepEqual(
    runs.map((item) => item.draft.scope),
    [{ kind: "slide" }, { kind: "selection", tumor_areas: {} }],
  );
  const whole = plannedRuns(["s1"], { ...picks, tumor: false }, cam, sam);
  assert.deepEqual(whole[0]?.draft.scope, { kind: "slide" });
});

test("a lab model or another cell model always runs the whole slide", () => {
  const picks = { tumor: false, outlines: true, types: false, tissue: false, quality: false };
  for (const other of [lab, model({ id: "hov", name: "hovernet" })]) {
    assert.equal(takesTumorAreas(other), false);
    const runs = plannedRuns(["s1"], picks, cam, other, "tumor-areas");
    assert.deepEqual(runs[0]?.draft.scope, { kind: "slide" });
  }
  assert.equal(takesTumorAreas(sam), true);
});

const firstText = (blockers: ReturnType<typeof areaBlockers>) => {
  const text = blockers[0]?.text;
  return typeof text === "string" ? text : "";
};

test("tumor areas block until every picked slide has a finished map that flags tumor", () => {
  const cells = { tumor: false, outlines: true, types: true, tissue: false, quality: false };
  assert.deepEqual(areaBlockers("tumor-areas", cells, [null, null]), []);
  assert.deepEqual(areaBlockers("slide", cells, ["no-tumor-map"]), []);
  const missing = areaBlockers("tumor-areas", cells, [null, "no-tumor-map"]);
  assert.match(
    firstText(missing),
    /no finished tumor map\. Make tumor regions first, draw an area/,
  );
  const empty = areaBlockers("tumor-areas", cells, ["no-tumor-area"]);
  assert.match(firstText(empty), /flags none\. Draw an area on the slide/);
  const together = areaBlockers("tumor-areas", { ...cells, tumor: true }, [null]);
  assert.match(firstText(together), /Make tumor regions first and cells after/);
  assert.equal(together[0]?.goTo, "Where to find cells");
});

const grandqc = model({
  id: "gqc",
  name: "grandqc-artefacts",
  version: "v1.0",
  title: "GrandQC",
  makes: ["regions", "heatmap"],
  licence: "CC BY-NC-SA 4.0, non-commercial use only",
  outputs: [{ output: "scan-quality", measured: null, data: null, result: null }],
});
const kather = model({
  id: "kat",
  name: "kather-resnet18",
  version: "v1.0",
  title: "Kather colorectal tissue types",
  makes: ["regions", "heatmap"],
  outputs: [{ output: "tissue-types", measured: null, data: null, result: null }],
});
const lizard = model({
  id: "liz",
  name: "hovernext-lizard",
  version: "v1.0",
  title: "HoVer-NeXt colon typer",
  tissue: "colon",
  outputs: [{ output: "cell-types", measured: null, data: null, result: null }],
});

test("tissue types and scan quality are their own outputs and the colon typer is no cell model", () => {
  const models = [cam, sam, grandqc, kather, lizard];
  assert.deepEqual(
    tissueModels(models).map((item) => item.id),
    ["kat"],
  );
  assert.deepEqual(
    qualityModels(models).map((item) => item.id),
    ["gqc"],
  );
  assert.deepEqual(
    colonTypers(models).map((item) => item.id),
    ["liz"],
  );
  assert.deepEqual(
    cellModels(models).map((item) => item.id),
    ["sam"],
  );
  assert.deepEqual(
    tumorModels(models).map((item) => item.id),
    ["cam"],
  );
  assert.equal(startingPicks(grandqc).quality, true);
  assert.equal(startingPicks(kather).tissue, true);
});

test("picked map outputs start one region map run each and a colon run types with the colon typer", () => {
  const picks = { tumor: false, outlines: true, types: true, tissue: true, quality: true };
  const runs = plannedRuns(["s1"], picks, cam, sam, "slide", {
    tissue: kather,
    quality: grandqc,
    colonTyper: lizard,
  });
  assert.deepEqual(
    runs.map((run) => [run.what, run.draft.parameters]),
    [
      [
        "Cell outlines and types",
        {
          detector: { name: "pathosam-hovernext", version: "v1.2" },
          typer: { name: "hovernext-lizard", version: "v1.0" },
        },
      ],
      ["Tissue types", { detector: { name: "kather-resnet18", version: "v1.0" } }],
      ["Scan quality", { detector: { name: "grandqc-artefacts", version: "v1.0" } }],
    ],
  );
  const only = { tumor: false, outlines: false, types: false, tissue: false, quality: true };
  assert.deepEqual(
    outputBlockers(1, only, cam, sam, { quality: grandqc }).map((item) => item.id),
    [],
  );
  assert.equal(toggled(only, "tissue", true).tissue, true);
});

test("the count of jobs is the count of runs that start", () => {
  assert.equal(newSetsText(1), "A new result set on each slide");
  assert.equal(newSetsText(2), "Two jobs and two new result sets on each slide");
  assert.equal(newSetsText(4), "Four jobs and four new result sets on each slide");
});

test("more slides than one run takes are named before the run is sent", () => {
  assert.deepEqual(tooManySlides(200), []);
  assert.equal(
    tooManySlides(203)[0]?.text,
    "One run takes 200 slides at most. Take out 3 and run them after this one.",
  );
});
