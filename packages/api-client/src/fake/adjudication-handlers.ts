import { HttpResponse, http, type RequestHandler } from "msw";
import { reportFormatSchema } from "../draft/report-layout.ts";
import {
  getGetDisagreementQueueMockHandler,
  getGetEvaluationReportMockHandler,
  getGetMyAdjudicationMockHandler,
  getGetSignOffSummaryMockHandler,
  getGetTaskEvaluationMockHandler,
  getListEvaluationChangesMockHandler,
  getListMyAdjudicationsMockHandler,
  getListTaskAdjudicationsMockHandler,
  getSendToAdjudicatorMockHandler,
  getSignOffReviewTaskMockHandler,
  getStartEvaluationVersionMockHandler,
} from "../generated/api.msw.ts";
import type {
  AdjudicationAnswer,
  AdjudicationDraft,
  AdjudicationObject,
  AdjudicatorOutlineDraft,
  AnonymousOutline,
  DecisionValue,
  DisagreementQueue,
  Evaluation,
  EvaluationChange,
  EvaluationChanges,
  EvaluationReport,
  MyAdjudication,
  MyAdjudicationTask,
  OutlineDraft,
  QueuedObject,
  QueuedObjectUpdate,
  QueueRow,
  SignOffSummary,
  TaskAdjudication,
} from "../generated/api.ts";
import { answersFor, countedFromAnswers, decisionSettingsFor } from "./decision-settings.ts";
import { taskDisplayFor } from "./display-settings.ts";
import { freshSignInRefusal } from "./fresh-sign-in.ts";
import {
  fakeQueueScene,
  type LiveRow,
  liveRow,
  queueState,
  queueTaskView,
  reviewsAreIn,
  signTask,
  startNextVersion,
} from "./queue-scene.ts";
import { savedNoteOf } from "./review-decisions.ts";
import { drawnPage, drawnTools, toReviewObjects, toThreads } from "./review-handlers.ts";
import {
  adjudications,
  type PersonKey,
  people,
  projectByCode,
  reviewTasks,
  type ScenarioReviewTask,
  scenarioNow,
  signedInAs,
  slideByIndex,
  slides,
} from "./scenario.ts";
import {
  adjudicator,
  changesAfterSignOff,
  comparisonNumbers,
  comparisonTask,
  confusion,
  editedRow,
  evaluationNumbers,
  lockedBy,
  opinionCounts,
  opinionQuestion,
  type QueueSeedRow,
  queueKey,
  queueRows,
  queueTask,
  queueTotalObjects,
  reasonCounts,
  reportFormats,
  reportSlideSeeds,
  reportTemplate,
  researcher,
  resultSetFacts,
  reviewerA,
  reviewerB,
  shownQueueRows,
  signature,
  wilsonInterval,
  worstObjects,
} from "./scenario-adjudication.ts";
import { rt13, rt18 } from "./scenario-review.ts";
import { studyTemplates } from "./scenario-task.ts";
import { fakeScores } from "./score-quality.ts";
import { outlineOverlapOf } from "./task-outline-overlap.ts";
import { fakeView } from "./view.ts";
import { toTaskStates } from "./work-handlers.ts";
import { inScenarioWorkspace } from "./workspace-scene.ts";

const task = () => {
  const found = reviewTasks.find((candidate) => candidate.code === queueTask);
  if (found === undefined) throw new Error(`no scenario task ${queueTask}`);
  return found;
};

const comparisonId = () =>
  reviewTasks.find((candidate) => candidate.code === comparisonTask.code)?.id;

const idOf = (key: PersonKey) => people[key].id;

const tagOf = (seed: QueueSeedRow): QueueRow["tag"] => {
  const [a, b] = seed.answers;
  if (seed.againstAi) return "outline";
  if (seed.answers.some((item) => item.reason === "Need a second look")) return "second";
  if (a.raw !== b.raw) return "differ";
  return "bothai";
};

const toQueueRow = (seed: QueueSeedRow): QueueRow => {
  const key = queueKey(seed);
  const live = liveRow(key);
  const decision = live.adjudicated
    ? {
        raw: live.adjudicated.raw,
        note: live.adjudicated.note ?? null,
        by_user_id: idOf(adjudicator),
        at: live.adjudicated.at,
      }
    : live.decision
      ? {
          raw: live.decision.raw,
          kept_type: live.decision.keptType ?? null,
          note: live.decision.note,
          by_user_id: idOf(live.decision.by),
          at: live.decision.at,
        }
      : null;
  return {
    key,
    slide_id: slideByIndex(seed.slide).id,
    slide_label: seed.slideLabel,
    object: seed.object,
    kind: seed.kind,
    ai: { class_name: seed.className, score: seed.score },
    size_mm: seed.sizeMm,
    tag: tagOf(seed),
    answers: seed.answers.map((item) => ({
      user_id: idOf(item.by),
      raw: item.raw,
      reason: item.reason,
      note: noteOf(seed, item.by, item.note),
      retyped_to: seed.edited?.by === item.by ? seed.edited.retypedTo : null,
    })),
    state: live.state,
    decision,
    adjudicator: live.adjudicator
      ? { user_id: idOf(live.adjudicator.by), note: live.adjudicator.note }
      : null,
    edited: live.edited ? { by_user_id: idOf(editedRow.by), on: editedRow.on } : null,
    ...outlinesOf(seed),
    settled_outline: live.settled
      ? {
          outline: live.settled.ring,
          from_user_id: live.settled.from ? idOf(live.settled.from) : null,
          by_user_id: idOf(live.settled.by),
          at: live.settled.at,
        }
      : null,
  };
};

const fallbackRing = [700, 500, 1000, 500, 1000, 750, 700, 750];

const outlinesOf = (
  seed: QueueSeedRow,
): Pick<QueueRow, "outline_differs" | "outline_overlap" | "outlines"> => {
  if (seed.outlineOverlap === undefined && seed.edited === undefined) return {};
  const slideId = slideByIndex(seed.slide).id;
  const ai = toReviewObjects(task().id, slideId).objects.find(
    (item) => item.object === seed.object,
  );
  const ring = ai?.outline ?? fallbackRing;
  const xs = ring.filter((_, index) => index % 2 === 0);
  const ys = ring.filter((_, index) => index % 2 === 1);
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2;
  const cy = (Math.min(...ys) + Math.max(...ys)) / 2;
  const width = Math.max(...xs) - Math.min(...xs);
  const shrunk = ring.map(
    (value, index) => (index % 2 === 0 ? cx : cy) + (value - (index % 2 === 0 ? cx : cy)) * 0.8,
  );
  const moved = ring.map((value, index) => (index % 2 === 0 ? value + width * 0.4 : value));
  const [first, second] = seed.answers;
  if (seed.outlineOverlap === undefined && seed.edited !== undefined) {
    return { outlines: [{ user_id: idOf(seed.edited.by), outline: shrunk }] };
  }
  if (seed.againstAi) {
    return {
      outline_differs: true,
      outline_overlap: seed.outlineOverlap ?? null,
      outlines: [{ user_id: idOf(first.by), outline: shrunk }],
    };
  }
  return {
    outline_differs: true,
    outline_overlap: seed.outlineOverlap ?? null,
    outlines: [
      { user_id: idOf(first.by), outline: shrunk },
      { user_id: idOf(second.by), outline: moved },
    ],
  };
};

const drawnRow = (row: QueueRow, index: number): QueueRow =>
  row.kind === "region"
    ? {
        ...row,
        drawn: true,
        drawn_by_user_id: people.LM.id,
        tool: drawnTools[index % drawnTools.length] ?? null,
        ai: { ...row.ai, score: null },
      }
    : row;

export const toDisagreementQueue = (taskId: string, drawn = false): DisagreementQueue => ({
  task_id: taskId,
  total_objects: queueTotalObjects,
  locked: reviewsAreIn() ? null : { user_id: idOf(lockedBy.by), slides_left: lockedBy.slidesLeft },
  rows: shownQueueRows(outlineOverlapOf(taskId))
    .map(toQueueRow)
    .map((row, index) => (drawn ? drawnRow(row, index) : row)),
  ai_result: !drawn,
});

const seedOf = (slideId: string, object: string) =>
  queueRows.find((seed) => slideByIndex(seed.slide).id === slideId && seed.object === object);

const noteOf = (seed: QueueSeedRow, who: PersonKey, seeded: string | null) =>
  who === signedInAs
    ? (savedNoteOf(task().id, slideByIndex(seed.slide).id, seed.object) ?? seeded)
    : seeded;

const answerOf = (seed: QueueSeedRow, who: PersonKey) => {
  const found = seed.answers.find((item) => item.by === who) ?? seed.answers[0];
  return { raw: found.raw, reason: found.reason, note: noteOf(seed, found.by, found.note) };
};

const forAdjudicator = (live: LiveRow) =>
  live.adjudicator?.by === adjudicator &&
  (live.state === "with-adjudicator" || live.state === "adjudicated");

const sentNote = () =>
  queueRows
    .map((seed) => liveRow(queueKey(seed)))
    .find((live) => forAdjudicator(live) && live.adjudicator?.note)?.adjudicator?.note ?? null;

const letters: [PersonKey, "A" | "B"][] = [
  [reviewerA, "A"],
  [reviewerB, "B"],
];

const letterOf = (who: PersonKey | null) => letters.find(([key]) => key === who)?.[1] ?? null;

const keyOfLetter = (letter: string) => letters.find(([, at]) => at === letter)?.[0] ?? null;

const letterOutlinesOf = (seed: QueueSeedRow): AnonymousOutline[] =>
  (outlinesOf(seed).outlines ?? []).flatMap((entry) => {
    const who = seed.answers.find((item) => idOf(item.by) === entry.user_id)?.by ?? null;
    const letter = letterOf(who);
    return letter ? [{ reviewer: letter, outline: entry.outline }] : [];
  });

const toAdjudicationObject = (seed: QueueSeedRow): AdjudicationObject => {
  const live = liveRow(queueKey(seed));
  return {
    key: queueKey(seed),
    slide_id: slideByIndex(seed.slide).id,
    slide_label: seed.slideLabel,
    object: seed.object,
    kind: seed.kind,
    ai: { class_name: seed.className, score: seed.score },
    size_mm: seed.sizeMm,
    reviewers: letters.map(([who, reviewer]) => ({ reviewer, ...answerOf(seed, who) })),
    decision: live.adjudicated?.raw ?? null,
    decision_note: live.adjudicated?.note ?? null,
    outlines: letterOutlinesOf(seed).sort((a, b) => a.reviewer.localeCompare(b.reviewer)),
    settled_outline: live.settled
      ? {
          outline: live.settled.ring,
          from_reviewer: letterOf(live.settled.from),
          at: live.settled.at,
        }
      : null,
  };
};

export const toMyAdjudication = (taskId: string, drawn = false): MyAdjudicationTask => ({
  task_id: taskId,
  asked_by_user_id: idOf(researcher),
  note: sentNote(),
  objects: queueRows
    .filter((seed) => forAdjudicator(liveRow(queueKey(seed))))
    .map(toAdjudicationObject)
    .map((object) =>
      drawn && object.kind === "region"
        ? { ...object, drawn: true, ai: { ...object.ai, score: null } }
        : object,
    ),
});

const counted = (keys: PersonKey[]) =>
  [...new Set(keys)].map((key) => ({
    user_id: idOf(key),
    count: keys.filter((item) => item === key).length,
  }));

const otherTask = (taskId: string) =>
  [...reviewTasks, rt18].find(
    (candidate) => candidate.id === taskId && candidate.code !== queueTask,
  );

const ownSignOffSummary = (current: ScenarioReviewTask): SignOffSummary => {
  const view = queueTaskView(current);
  const total = view.slides * view.reviewers.length;
  const submitted = view.reviewers.reduce((sum, key) => sum + (view.progress[key] ?? 0), 0);
  const signed = view.status === "signed";
  return {
    task_id: view.id,
    version: 1,
    reviewer_ids: view.reviewers.map(idOf),
    reviews: {
      slides: view.slides,
      submitted,
      total,
      opinion_forms: submitted,
      behind: view.reviewers
        .map((key) => ({
          user_id: idOf(key),
          slides_left: view.slides - (view.progress[key] ?? 0),
        }))
        .filter((row) => row.slides_left > 0),
    },
    queue: {
      total: 0,
      resolved: 0,
      by_researcher: 0,
      by_adjudicator: [],
      with_adjudicator: [],
      left_open: [],
    },
    objects: { total: resultSetFacts.objects, undecided: 0 },
    open_threads: { total: 0, slides: [] },
    result_set: resultSetFacts,
    signature: signed
      ? { by_user_id: idOf(signature.by), at: signature.at, checksum: signature.checksum }
      : null,
    changes: [],
    next_version: null,
  };
};

export const toSignOffSummary = (taskId: string): SignOffSummary => {
  const own = otherTask(taskId);
  if (own !== undefined) return ownSignOffSummary(own);
  const current = task();
  const state = queueState();
  const live = shownQueueRows(outlineOverlapOf(taskId)).map((seed) => ({
    seed,
    live: liveRow(queueKey(seed)),
  }));
  const total = current.slides * current.reviewers.length;
  const inAll = reviewsAreIn();
  const submitted = inAll
    ? total
    : current.reviewers.reduce((sum, key) => sum + (current.progress[key] ?? 0), 0);
  const behind = inAll
    ? []
    : current.reviewers
        .map((key) => ({
          user_id: idOf(key),
          slides_left: current.slides - (current.progress[key] ?? 0),
        }))
        .filter((row) => row.slides_left > 0);
  const states = live.map((item) => item.live.state);
  const openThreads = slides
    .map((slide) => ({
      slide_label: slide.label,
      count: toThreads(current.id, slide.id, false).length,
    }))
    .filter((row) => row.count > 0);
  return {
    task_id: taskId,
    version: 1,
    reviewer_ids: current.reviewers.map(idOf),
    reviews: { slides: current.slides, submitted, total, opinion_forms: submitted, behind },
    queue: {
      total: live.length,
      resolved: states.filter((value) => ["decided", "left-open", "adjudicated"].includes(value))
        .length,
      by_researcher: states.filter((value) => value === "decided").length,
      by_adjudicator: counted(
        live.flatMap((item) => (item.live.state === "adjudicated" ? [adjudicator] : [])),
      ),
      with_adjudicator: counted(
        live.flatMap((item) =>
          item.live.state === "with-adjudicator" && item.live.adjudicator
            ? [item.live.adjudicator.by]
            : [],
        ),
      ),
      left_open: live
        .filter((item) => item.live.state === "left-open")
        .map((item) => ({ object: item.seed.object, slide_label: item.seed.slideLabel })),
    },
    objects: { total: resultSetFacts.objects, undecided: 0 },
    open_threads: {
      total: openThreads.reduce((sum, row) => sum + row.count, 0),
      slides: openThreads,
    },
    result_set: resultSetFacts,
    signature: state.signed
      ? { by_user_id: idOf(signature.by), at: signature.at, checksum: signature.checksum }
      : null,
    changes: loggedChanges(state.signed),
    next_version: state.nextVersion
      ? {
          version: 2,
          reason: state.nextVersion.reason,
          by_user_id: idOf(researcher),
          started_at: state.nextVersion.at,
        }
      : null,
  };
};

const decisionsOf = (taskId: string): Evaluation["decisions"] => {
  const code = [...reviewTasks, rt13].find((candidate) => candidate.id === taskId)?.code ?? "";
  const answers = answersFor(code);
  if (answers === null) {
    return {
      style: "agree",
      counts_as: ["disagree", "disagree", "unsure", "agree", "agree"],
      counted: { agree: 0, disagree: 0, unsure: 2 },
      answers: { unsure: 2 },
    };
  }
  const settings = decisionSettingsFor(code);
  return {
    style: settings.style,
    counts_as: settings.counts_as,
    counted: countedFromAnswers(answers, settings.counts_as),
    answers,
  };
};

const cellScopes: ReadonlySet<string> = new Set(["random-cells", "cells-below-score"]);

const ratio = (numerator: number, denominator: number) => ({
  value: denominator === 0 ? null : numerator / denominator,
  numerator,
  denominator,
  interval: wilsonInterval(numerator, denominator),
});

const f1Of = (truePositives: number, falsePositives: number, falseNegatives: number) => {
  const denominator = 2 * truePositives + falsePositives + falseNegatives;
  return denominator === 0 ? null : (2 * truePositives) / denominator;
};

const cellClass = (
  className: string,
  truePositives: number,
  falsePositives: number,
  unsure: number,
): Evaluation["classes"][number] => {
  const f1 = f1Of(truePositives, falsePositives, 0);
  return {
    kind: "cell",
    class_name: className,
    true_positives: truePositives,
    false_positives: falsePositives,
    false_negatives: 0,
    unsure,
    undecided: 0,
    precision: ratio(truePositives, truePositives + falsePositives),
    sensitivity: ratio(truePositives, truePositives),
    f1,
    f1_interval: f1 === null ? null : { low: Math.max(0, f1 - 0.08), high: Math.min(1, f1 + 0.05) },
  };
};

export const cellTaskClasses: readonly Evaluation["classes"][number][] = [
  cellClass("Immune", 22, 3, 1),
  cellClass("Stroma", 3, 1, 0),
];

const cellOverall = (): Evaluation["classes"][number] => {
  const sum = (pick: (row: Evaluation["classes"][number]) => number) =>
    cellTaskClasses.reduce((total, row) => total + pick(row), 0);
  return cellClass(
    "all",
    sum((row) => row.true_positives),
    sum((row) => row.false_positives),
    sum((row) => row.unsure),
  );
};

const isCellTask = (taskId: string) =>
  cellScopes.has(reviewTasks.find((candidate) => candidate.id === taskId)?.scope ?? "");

const regionEvaluation = (taskId: string, drawn: boolean): Evaluation => {
  const numbers = taskId === comparisonId() ? comparisonNumbers : evaluationNumbers;
  const tumor = {
    kind: "region",
    class_name: "Tumor",
    true_positives: numbers.sensitivity.numerator,
    false_positives: numbers.precision.denominator - numbers.precision.numerator,
    false_negatives: numbers.sensitivity.denominator - numbers.sensitivity.numerator,
    unsure: 2,
    undecided: 0,
    precision: numbers.precision,
    sensitivity: numbers.sensitivity,
    f1: numbers.f1,
    f1_interval: numbers.f1Interval,
  };
  const total = Object.values(opinionCounts).reduce((sum, value) => sum + value, 0);
  const mean =
    Object.entries(opinionCounts).reduce((sum, [score, count]) => sum + Number(score) * count, 0) /
    Math.max(total, 1);
  return {
    task_id: taskId,
    sample: false,
    ai_result: !drawn,
    decisions: decisionsOf(taskId),
    display: taskDisplayFor(task().code),
    presets: [],
    scores: drawn ? null : fakeScores(),
    classes: [tumor],
    overall: [tumor],
    dice: { Tumor: numbers.dice },
    kappa: [
      {
        first: idOf(reviewerB),
        second: idOf(reviewerA),
        value: numbers.kappa,
        objects: 660,
        interval: numbers.kappaInterval,
      },
    ],
    mean_kappa: numbers.kappa,
    mean_kappa_interval: numbers.kappaInterval,
    fleiss_kappa: null,
    fleiss_kappa_interval: null,
    krippendorff_alpha: numbers.kappa,
    krippendorff_alpha_interval: numbers.kappaInterval,
    weighted_kappa: [],
    mean_weighted_kappa: null,
    mean_weighted_kappa_interval: null,
    certainty_alpha: null,
    certainty_alpha_interval: null,
    bootstrap_seed: 42,
    bootstrap_resamples: 2000,
    cell_agreement_with_ai: numbers.cellsAgreed,
    cell_agreement_between_reviewers: numbers.cellsBetweenReviewers,
    reasons: reasonCounts,
    opinions: [
      {
        key: opinionQuestion.key,
        count: total,
        mean: Math.round(mean * 100) / 100,
        spread: null,
        counts: opinionCounts,
        texts: [],
        alpha: null,
        alpha_interval: null,
      },
    ],
  };
};

export const toTaskEvaluation = (taskId: string, drawn = false): Evaluation => {
  const base = regionEvaluation(taskId, drawn);
  if (!isCellTask(taskId)) return base;
  const noRegions = { ...cellClass("all", 0, 0, 0), kind: "region" };
  return {
    ...base,
    classes: [...cellTaskClasses],
    overall: [noRegions, cellOverall()],
    dice: {},
  };
};

const loggedChanges = (signed: boolean): EvaluationChange[] =>
  signed
    ? changesAfterSignOff.map((change) => ({
        version: 1,
        by_user_id: idOf(change.by),
        at: change.at,
        object: change.object,
        slide_label: change.slideLabel,
        text: change.text,
        reason: change.reason,
      }))
    : [];

export const toEvaluationChanges = (taskId: string): EvaluationChanges => ({
  task_id: taskId,
  signed_version: queueState().signed ? Math.max(1, queueState().signedVersions) : null,
  checksum: queueState().signed ? signature.checksum : null,
  changes: loggedChanges(queueState().signed),
});

export const toEvaluationReport = (taskId: string): EvaluationReport => {
  const current = task();
  const project = projectByCode(current.project);
  const template = studyTemplates.find((item) => item.key === "sn");
  const other = taskId === comparisonId();
  return {
    task_id: taskId,
    task_code: other ? comparisonTask.code : current.code,
    round_name: other ? "Round 1" : "Round 2",
    model: other ? comparisonTask.model : "CAMELYON tumor model v1.0",
    project: { id: project.id, code: project.code, name: project.name },
    lab: { name: "Fakultní nemocnice Vltava", short: "FV" },
    slides: current.slides,
    objects: queueTotalObjects,
    reviewer_ids: current.reviewers.map(idOf),
    adjudicators: 1,
    version: Math.max(1, queueState().signedVersions),
    signed_at: queueState().signed ? signature.at : null,
    signed_by_user_id: queueState().signed ? idOf(signature.by) : null,
    template: {
      id: template?.id ?? "sentinel-node",
      name: reportTemplate.name,
      version: reportTemplate.version,
      latest_version: reportTemplate.latestVersion,
      retired_on: fakeQueueScene().retired ? reportTemplate.retiredOn : null,
      blocks: [...reportTemplate.blocks],
      format: reportFormatSchema.parse({}),
    },
    formats: reportFormats,
    confusion,
    worst: worstObjects.map((row) => ({
      object: row.object,
      slide_id: slideByIndex(row.slide).id,
      slide_label: row.label,
      what: row.what,
      answers: row.answers.map((raw, index) => ({
        user_id: idOf(current.reviewers[index] ?? reviewerB),
        raw,
      })),
    })),
    slide_rows: reportSlideSeeds.map((seed) => ({
      slide_id: slideByIndex(seed.slide).id,
      label: seed.label,
      objects: seed.objects,
      disagreements: seed.disagreements,
      review_ms: seed.reviewMs,
    })),
    opinion_question: opinionQuestion.text,
    changes: loggedChanges(queueState().signed),
    first_read_changes: current.reviewers.slice(0, 2).flatMap((key, index) => [
      {
        question_key: "diagnosis",
        question: "Your diagnosis for this slide",
        reviewer_id: idOf(key),
        answer: "No tumour",
        stayed: 6 - index,
        changed: 2 + index,
        raised: 0,
        lowered: 0,
        moves: [{ to: "Macrometastasis", count: 2 + index }],
        share: {
          value: (2 + index) / 8,
          numerator: 2 + index,
          denominator: 8,
          interval: { low: 0.07, high: 0.59 },
        },
      },
      {
        question_key: "certainty",
        question: "How sure are you?",
        reviewer_id: idOf(key),
        answer: "3",
        stayed: 4,
        changed: 3,
        raised: 2,
        lowered: 1,
        moves: [
          { to: "2", count: 1 },
          { to: "4", count: 2 },
        ],
        share: { value: 3 / 7, numerator: 3, denominator: 7, interval: { low: 0.16, high: 0.75 } },
      },
    ]),
  };
};

const taskPath = "*/api/review-tasks/:taskId";

const sendToAdjudicatorInScene = async (request: Request): Promise<QueuedObject[]> => {
  const body = (await request.json()) as AdjudicationDraft;
  const who =
    Object.values(people).find((person) => person.id === body.adjudicator_user_id)?.key ??
    adjudicator;
  for (const item of body.objects) {
    const seed = seedOf(item.slide_id, item.object);
    if (seed === undefined) continue;
    Object.assign(liveRow(queueKey(seed)), {
      state: "with-adjudicator",
      adjudicator: { by: who, note: body.note },
      decision: null,
    });
  }
  return [];
};

const toMyAdjudications = (): MyAdjudication[] =>
  adjudications
    .filter((item) => inScenarioWorkspace() && item.adjudicator === fakeView().viewer)
    .map((item) => {
      const task = reviewTasks.find((candidate) => candidate.code === item.task);
      if (task === undefined) throw new Error(`no scenario task ${item.task}`);
      const project = projectByCode(task.project);
      const slide = slideByIndex(item.slide);
      return {
        id: item.id,
        task_id: task.id,
        task_code: task.code,
        task_name: task.name,
        project: { id: project.id, code: project.code, name: project.name },
        asked_by_user_id: people[item.askedBy].id,
        slide_id: slide.id,
        slide_label: slide.label,
        objects: item.objects,
        decided: item.decided,
        sent_at: item.sentAt,
      };
    });

type ObjectParams = { taskId: string; slideId: string; objectId: string };

const objectOf = (params: ObjectParams) =>
  seedOf(params.slideId, decodeURIComponent(params.objectId));

const notQueued = () => HttpResponse.json({ status: 404 }, { status: 404 });

const updateQueuedObjectInScene = () =>
  http.post<ObjectParams>(
    `${taskPath}/disagreement-queue/:slideId/:objectId`,
    async ({ params, request }) => {
      const seed = objectOf(params);
      if (seed === undefined) return notQueued();
      const body = (await request.json()) as QueuedObjectUpdate;
      const live = liveRow(queueKey(seed));
      if (body.action === "decide" && body.raw) {
        Object.assign(live, {
          state: "decided",
          decision: { raw: body.raw, note: body.note ?? null, by: researcher, at: scenarioNow },
        });
      }
      if (body.action === "keep-type") {
        if (!body.raw || seed.edited?.retypedTo !== body.raw) {
          return HttpResponse.json(
            { status: 400, code: "not-retyped", title: "No reviewer gave this object that type" },
            { status: 400 },
          );
        }
        Object.assign(live, {
          state: "decided",
          decision: {
            raw: "",
            keptType: body.raw,
            note: body.note ?? null,
            by: researcher,
            at: scenarioNow,
          },
        });
      }
      if (body.action === "leave-open") Object.assign(live, { state: "left-open", decision: null });
      if (body.action === "look-again") Object.assign(live, { state: "look-again", edited: false });
      if (body.action === "keep-decisions") live.edited = false;
      return HttpResponse.json<QueueRow>(toQueueRow(seed));
    },
  );

const ringOf = (geometry: OutlineDraft["geometry"]): number[] => {
  if (geometry?.type !== "Polygon") return [];
  const [ring = []] = geometry.coordinates as number[][][];
  return ring.slice(0, -1).flatMap((point) => [point[0] ?? 0, point[1] ?? 0]);
};

const pickedRing = (seed: QueueSeedRow, from: PersonKey) =>
  outlinesOf(seed).outlines?.find((entry) => entry.user_id === idOf(from))?.outline ?? [];

const queueOutlinePath = `${taskPath}/disagreement-queue/:slideId/:objectId/outline`;

const settleQueuedOutlineInScene = () =>
  http.put<ObjectParams>(queueOutlinePath, async ({ params, request }) => {
    const seed = objectOf(params);
    if (seed === undefined) return notQueued();
    const body = (await request.json()) as OutlineDraft;
    const from = seed.answers.find((item) => idOf(item.by) === body.from_user_id)?.by ?? null;
    liveRow(queueKey(seed)).settled = {
      ring: from ? pickedRing(seed, from) : ringOf(body.geometry),
      from,
      by: researcher,
      at: scenarioNow,
    };
    return HttpResponse.json<QueueRow>(toQueueRow(seed));
  });

const clearQueuedOutlineInScene = () =>
  http.delete<ObjectParams>(queueOutlinePath, ({ params }) => {
    const seed = objectOf(params);
    if (seed === undefined) return notQueued();
    liveRow(queueKey(seed)).settled = null;
    return HttpResponse.json<QueueRow>(toQueueRow(seed));
  });

const adjudicationOutlinePath = `${taskPath}/adjudication/:slideId/:objectId/outline`;

const settleAdjudicationOutlineInScene = () =>
  http.put<ObjectParams>(adjudicationOutlinePath, async ({ params, request }) => {
    const seed = objectOf(params);
    if (seed === undefined) return notQueued();
    const body = (await request.json()) as AdjudicatorOutlineDraft;
    const from = body.reviewer ? keyOfLetter(body.reviewer) : null;
    liveRow(queueKey(seed)).settled = {
      ring: from ? pickedRing(seed, from) : ringOf(body.geometry),
      from,
      by: adjudicator,
      at: scenarioNow,
    };
    return HttpResponse.json<AdjudicationObject>(toAdjudicationObject(seed));
  });

const clearAdjudicationOutlineInScene = () =>
  http.delete<ObjectParams>(adjudicationOutlinePath, ({ params }) => {
    const seed = objectOf(params);
    if (seed === undefined) return notQueued();
    liveRow(queueKey(seed)).settled = null;
    return HttpResponse.json<AdjudicationObject>(toAdjudicationObject(seed));
  });

const decideAdjudicationInScene = () =>
  http.post<ObjectParams>(
    `${taskPath}/adjudication/:slideId/:objectId`,
    async ({ params, request }) => {
      const seed = objectOf(params);
      if (seed === undefined) return notQueued();
      const body = (await request.json()) as AdjudicationAnswer;
      Object.assign(liveRow(queueKey(seed)), {
        state: "adjudicated",
        adjudicated: { raw: body.raw, at: scenarioNow, note: body.note?.trim() || null },
      });
      return HttpResponse.json<AdjudicationObject>(toAdjudicationObject(seed));
    },
  );

const plainValues: readonly string[] = ["agree", "disagree", "unsure"];

const valueOfRaw = (raw: string, className: string): DecisionValue =>
  plainValues.includes(raw) ? (raw as DecisionValue) : raw === className ? "agree" : "disagree";

export const toTaskAdjudications = (): TaskAdjudication[] =>
  queueRows.flatMap((seed) => {
    const live = liveRow(queueKey(seed));
    if (live.adjudicator === null) return [];
    const decided = live.adjudicated;
    return [
      {
        adjudication_id: `00000000-0000-4000-8040-${String(queueRows.indexOf(seed) + 1).padStart(12, "0")}`,
        slide_id: slideByIndex(seed.slide).id,
        slide_label: seed.slideLabel,
        object: seed.object,
        adjudicator_user_id: idOf(live.adjudicator.by),
        sent_at: scenarioNow,
        declined: live.state === "declined",
        reviewer_decisions: seed.answers.length,
        decision: decided
          ? {
              answer: decided.raw,
              answer_class_id: null,
              value: valueOfRaw(decided.raw, seed.className),
              note: decided.note ?? null,
            }
          : null,
      },
    ];
  });

export function adjudicationHandlers(): RequestHandler[] {
  return [
    getListTaskAdjudicationsMockHandler(() => toTaskAdjudications()),
    getGetDisagreementQueueMockHandler(({ params, request }) =>
      toDisagreementQueue(String(params.taskId), drawnPage(request)),
    ),
    updateQueuedObjectInScene(),
    settleQueuedOutlineInScene(),
    clearQueuedOutlineInScene(),
    settleAdjudicationOutlineInScene(),
    clearAdjudicationOutlineInScene(),
    getGetMyAdjudicationMockHandler(({ params, request }) =>
      toMyAdjudication(String(params.taskId), drawnPage(request)),
    ),
    decideAdjudicationInScene(),
    getSendToAdjudicatorMockHandler(({ request }) => sendToAdjudicatorInScene(request)),
    getListMyAdjudicationsMockHandler(() => toMyAdjudications()),
    getGetTaskEvaluationMockHandler(({ params, request }) =>
      toTaskEvaluation(String(params.taskId), drawnPage(request)),
    ),
    getGetEvaluationReportMockHandler(({ params }) => toEvaluationReport(String(params.taskId))),
    getGetSignOffSummaryMockHandler(({ params }) => toSignOffSummary(String(params.taskId))),
    getListEvaluationChangesMockHandler(({ params }) => toEvaluationChanges(String(params.taskId))),
    getStartEvaluationVersionMockHandler(async ({ request }) => {
      const body = (await request.json()) as { reason: string };
      startNextVersion(body.reason, scenarioNow);
      return {
        version: 2,
        reason: body.reason,
        by_user_id: idOf(researcher),
        started_at: scenarioNow,
      };
    }),
    http.post("*/api/review-tasks/:taskId/sign-off", () => freshSignInRefusal() ?? undefined),
    getSignOffReviewTaskMockHandler(({ params }) => {
      const signing = otherTask(String(params.taskId)) ?? task();
      signTask(signing);
      return toTaskStates(signing);
    }),
  ];
}
