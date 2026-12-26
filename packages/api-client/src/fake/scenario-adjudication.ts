import type { ReportBlock } from "../generated/api.ts";
import type { PersonKey } from "./scenario.ts";

export type QueueValue = "agree" | "disagree" | "unsure";

export type QueueSeedAnswer = {
  by: PersonKey;
  raw: QueueValue;
  reason: string | null;
  note: string | null;
};

export type QueueSeedRow = {
  slide: number;
  slideLabel: string;
  object: string;
  kind: "region" | "cell";
  className: string;
  score: number;
  sizeMm: number | null;
  answers: [QueueSeedAnswer, QueueSeedAnswer];
  outlineOverlap?: number;
  againstAi?: boolean;
  edited?: { by: PersonKey; retypedTo: string | null };
};

const answer = (
  by: PersonKey,
  raw: QueueValue,
  reason: string | null = null,
  note: string | null = null,
): QueueSeedAnswer => ({ by, raw, reason, note });

export const queueTask = "RT-14";
export const queueTotalObjects = 660;
export const researcher: PersonKey = "DH";
export const adjudicator: PersonKey = "AK";
export const reviewerA: PersonKey = "SM";
export const reviewerB: PersonKey = "LM";
export const lockedBy = { by: "SM" as PersonKey, slidesLeft: 8 };

export const queueRows: QueueSeedRow[] = [
  {
    slide: 1,
    slideLabel: "A1",
    object: "T2",
    kind: "region",
    className: "Tumor",
    score: 0.91,
    sizeMm: 6.2,
    answers: [
      answer(
        "LM",
        "disagree",
        "Boundary is off",
        "Runs past the capsule fold, about 0.4 mm. @Daniel Hruška worth a CK level?",
      ),
      answer("SM", "agree"),
    ],
  },
  {
    slide: 1,
    slideLabel: "A1",
    object: "T4",
    kind: "region",
    className: "Tumor",
    score: 0.58,
    sizeMm: 0.75,
    answers: [
      answer("LM", "unsure", "Need a second look"),
      answer("SM", "disagree", "Not tumor", "Reactive sinus histiocytes, no atypia."),
    ],
  },
  {
    slide: 1,
    slideLabel: "A1",
    object: "T5",
    kind: "region",
    className: "Tumor",
    score: 0.52,
    sizeMm: 0.4,
    answers: [
      answer("LM", "disagree", "Artefact or fold", "Crush artefact at the cut edge."),
      answer("SM", "agree"),
    ],
    outlineOverlap: 0.42,
  },
  {
    slide: 1,
    slideLabel: "A1",
    object: "T1·C212",
    kind: "cell",
    className: "Tumor",
    score: 0.48,
    sizeMm: null,
    answers: [answer("LM", "unsure", "Border unclear"), answer("SM", "agree")],
  },
  {
    slide: 1,
    slideLabel: "A1",
    object: "T1·C145",
    kind: "cell",
    className: "Tumor",
    score: 0.46,
    sizeMm: null,
    answers: [
      answer("LM", "disagree", "It is an immune cell"),
      answer("SM", "disagree", "It is an immune cell", "Histiocyte, bean-shaped nucleus."),
    ],
  },
  {
    slide: 4,
    slideLabel: "CMU-1-Small-Region-tumor_031.svs",
    object: "T1",
    kind: "region",
    className: "Tumor",
    score: 0.88,
    sizeMm: 3.1,
    answers: [
      answer("LM", "agree"),
      answer("SM", "disagree", "Not tumor", "Germinal centre with tingible body macrophages."),
    ],
  },
  {
    slide: 5,
    slideLabel: "tumor_044",
    object: "T2·C88",
    kind: "cell",
    className: "Immune",
    score: 0.52,
    sizeMm: null,
    answers: [
      answer("LM", "disagree", "It is a tumor cell", "Large nucleolus, a tumor cell."),
      answer("SM", "disagree", "It is a tumor cell"),
    ],
    edited: { by: "LM", retypedTo: "Tumor" },
  },
  {
    slide: 1,
    slideLabel: "A1",
    object: "T6",
    kind: "region",
    className: "Tumor",
    score: 0.77,
    sizeMm: 1.9,
    answers: [answer("LM", "agree"), answer("SM", "agree")],
    outlineOverlap: 0.7,
    againstAi: true,
  },
];

export const shownQueueRows = (taskOverlap: number) =>
  queueRows.filter((seed) => !seed.againstAi || taskOverlap > (seed.outlineOverlap ?? 0) * 100);

export const queueKey = (row: Pick<QueueSeedRow, "slideLabel" | "object">) =>
  `${row.slideLabel}:${row.object}`;

export const sentToAdjudicator = ["A1:T4", "A1:T5", "A1:T1·C145"];

export const declinedNote = "Not my area, ask Jan.";

export const adjudicatorDecisions: Record<string, { raw: QueueValue; at: string }> = {
  "A1:T4": { raw: "disagree", at: "2026-10-17T13:30:00+02:00" },
  "A1:T5": { raw: "disagree", at: "2026-10-17T13:34:00+02:00" },
  "A1:T1·C145": { raw: "disagree", at: "2026-10-17T13:37:00+02:00" },
};

export const researcherDecisions: Record<string, { raw: QueueValue; note: string; at: string }> = {
  "A1:T2": {
    raw: "disagree",
    note: "Agree with Lenka, the boundary runs past the fold.",
    at: "2026-10-17T11:05:00+02:00",
  },
  "tumor_044:T2·C88": {
    raw: "disagree",
    note: "Tumor cell, both reviewers were right.",
    at: "2026-10-17T11:12:00+02:00",
  },
};

export const leftOpen = ["A1:T1·C212", "CMU-1-Small-Region-tumor_031.svs:T1"];

export const editedRow = { key: "A1:T2", by: "LM" as PersonKey, on: "2026-10-16" };

export const signature = {
  by: "DH" as PersonKey,
  at: "2026-10-15T14:02:00+02:00",
  checksum: "sha256:8c1f…a90e",
};

export const changesAfterSignOff = [
  {
    by: "DH" as PersonKey,
    at: "2026-10-16T09:12:00+02:00",
    object: "T4",
    slideLabel: "A1",
    text: "disagree changed to not sure",
    reason: "second look with the CK slide",
  },
];

export const resultSetFacts = { name: "CAMELYON v1.0", objects: 660, added: 1 };

const wilsonZ = 1.959963984540054;

export function wilsonInterval(numerator: number, denominator: number) {
  if (denominator <= 0 || numerator < 0 || numerator > denominator) return null;
  const value = numerator / denominator;
  const spread = (wilsonZ * wilsonZ) / denominator;
  const centre = (value + spread / 2) / (1 + spread);
  const margin =
    (wilsonZ * Math.sqrt((value * (1 - value)) / denominator + spread / denominator / 4)) /
    (1 + spread);
  return { low: Math.max(0, centre - margin), high: Math.min(1, centre + margin) };
}

export const evaluationNumbers = {
  sensitivity: {
    value: 0.92,
    numerator: 46,
    denominator: 50,
    interval: wilsonInterval(46, 50),
  },
  precision: {
    value: 0.88,
    numerator: 46,
    denominator: 52,
    interval: wilsonInterval(46, 52),
  },
  f1: 92 / 102,
  f1Interval: { low: 0.82, high: 0.96 },
  dice: {
    value: 0.86,
    numerator: 43,
    denominator: 50,
    interval: { low: 0.78, high: 0.92 },
  },
  kappa: 0.71,
  kappaInterval: { low: 0.61, high: 0.79 },
  cellsAgreed: {
    value: 0.91,
    numerator: 1110,
    denominator: 1220,
    interval: wilsonInterval(1110, 1220),
  },
  cellsBetweenReviewers: {
    value: 0.94,
    numerator: 1147,
    denominator: 1220,
    interval: wilsonInterval(1147, 1220),
  },
};

export const comparisonNumbers = {
  sensitivity: {
    value: 0.84,
    numerator: 42,
    denominator: 50,
    interval: wilsonInterval(42, 50),
  },
  precision: {
    value: 0.91,
    numerator: 42,
    denominator: 46,
    interval: wilsonInterval(42, 46),
  },
  f1: 84 / 96,
  f1Interval: { low: 0.78, high: 0.94 },
  dice: {
    value: 0.88,
    numerator: 44,
    denominator: 50,
    interval: { low: 0.81, high: 0.93 },
  },
  kappa: 0.66,
  kappaInterval: { low: 0.55, high: 0.75 },
  cellsAgreed: {
    value: 0.87,
    numerator: 1061,
    denominator: 1220,
    interval: wilsonInterval(1061, 1220),
  },
  cellsBetweenReviewers: {
    value: 0.9,
    numerator: 1098,
    denominator: 1220,
    interval: wilsonInterval(1098, 1220),
  },
};

export const comparisonTask = { code: "RT-15", model: "PathoSAM v1.2" };

export const reasonCounts: [string, number][] = [
  ["wrong_class", 38],
  ["boundary_off", 21],
  ["not_class", 14],
  ["artefact", 6],
  ["two_regions", 3],
];

export const opinionQuestion = { key: "acceptable", text: "Is the AI result acceptable?" };

export const opinionCounts: Record<string, number> = { "1": 0, "2": 1, "3": 4, "4": 12, "5": 7 };

export const confusion = {
  classes: ["Tumor", "Immune", "Stroma", "Other"],
  counts: [
    [412, 18, 6, 4],
    [21, 388, 12, 9],
    [5, 14, 201, 7],
    [3, 11, 8, 101],
  ],
};

export const worstObjects: {
  object: string;
  slide: number;
  label: string;
  what: string;
  answers: [QueueValue, QueueValue];
}[] = [
  { object: "T2", slide: 1, label: "A1", what: "Tumor region", answers: ["disagree", "agree"] },
  { object: "T4", slide: 1, label: "A1", what: "Tumor region", answers: ["unsure", "disagree"] },
  { object: "T5", slide: 1, label: "A1", what: "Tumor region", answers: ["disagree", "agree"] },
  { object: "T1·C212", slide: 1, label: "A1", what: "Tumor cell", answers: ["unsure", "agree"] },
  {
    object: "T1·C145",
    slide: 1,
    label: "A1",
    what: "Tumor cell",
    answers: ["disagree", "disagree"],
  },
  {
    object: "T1",
    slide: 4,
    label: "CMU-1-Small-Region-tumor_031.svs",
    what: "Tumor region",
    answers: ["agree", "disagree"],
  },
];

export const reportTemplate = {
  name: "Sentinel node AI evaluation",
  version: 2,
  latestVersion: 3,
  retiredOn: "2026-10-14",
  blocks: [
    {
      kind: "headline-numbers",
      title: "Results",
      width: "full",
      metrics: ["sensitivity", "precision", "dice", "kappa", "cell-agreement"],
    },
    { kind: "confusion-matrix", title: "Cell types, AI against the consensus", width: "full" },
    { kind: "disagreement-reasons", title: "Why reviewers disagreed", width: "half" },
    { kind: "opinion-answers", title: "Opinion answers", width: "half" },
    { kind: "worst-objects", title: "Objects, worst first", width: "full" },
    { kind: "text", title: "Methods", width: "full" },
  ] satisfies ReportBlock[] as ReportBlock[],
};

export const reportFormats = [
  { key: "pdf", label: "PDF, this layout" },
  { key: "docx", label: "Word, this layout, editable" },
  { key: "decisions", label: "Decisions per object, CSV" },
  { key: "objects", label: "Objects with full IDs, CSV" },
  { key: "geojson", label: "Reviewed annotations, GeoJSON" },
];

export const reportSlideSeeds = [
  { slide: 1, label: "A1", objects: 240, disagreements: 4, reviewMs: 840_000 },
  {
    slide: 4,
    label: "CMU-1-Small-Region-tumor_031.svs",
    objects: 215,
    disagreements: 1,
    reviewMs: 660_000,
  },
  { slide: 5, label: "tumor_044", objects: 205, disagreements: 1, reviewMs: 720_000 },
];
