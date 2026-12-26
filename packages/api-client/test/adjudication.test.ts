import assert from "node:assert/strict";
import { after, afterEach, before, test } from "node:test";
import { setupServer } from "msw/node";
import {
  defaultFakeQueueScene,
  fakeApiHandlers,
  forgetFakeSignIn,
  markFakeSignIn,
  resetQueueState,
  scenario,
  setFakeQueueScene,
} from "../src/fake/index.ts";
import {
  decideAdjudication,
  getDisagreementQueue,
  getEvaluationReport,
  getMyAdjudication,
  getReviewTaskStates,
  getSignOffSummary,
  getTaskEvaluation,
  sendToAdjudicator,
  signOffReviewTask,
  startEvaluationVersion,
  updateQueuedObject,
} from "../src/index.ts";

const server = setupServer(...fakeApiHandlers("all"));
let patchedFetch: typeof fetch;

before(() => {
  server.listen({ onUnhandledFrame: "error" });
  patchedFetch = globalThis.fetch;
  globalThis.fetch = (input, init) =>
    patchedFetch(new URL(input instanceof Request ? input.url : input, "http://app.test"), init);
});

afterEach(() => {
  setFakeQueueScene(defaultFakeQueueScene);
  resetQueueState();
});

after(() => {
  server.close();
  globalThis.fetch = patchedFetch;
});

const { people, reviewTasks } = scenario;
const rt14 = reviewTasks.find((task) => task.code === "RT-14")?.id ?? "";
const open = { ...defaultFakeQueueScene, stage: "open" as const };

function body<Response extends { status: number; data: unknown }>(
  response: Response,
): Extract<Response, { status: 200 }>["data"] {
  assert.equal(response.status, 200);
  return (response as Extract<Response, { status: 200 }>).data;
}

const summaryOf = async (taskId: string) => {
  const response = await getSignOffSummary(taskId);
  assert.ok(response.status === 200);
  return response.data;
};

test("the queue holds the mock's seven objects with five where reviewers differ", async () => {
  setFakeQueueScene(open);
  const queue = body(await getDisagreementQueue(rt14));
  assert.equal(queue.locked, null);
  assert.deepEqual(
    queue.rows.map((row) => `${row.slide_label}:${row.object}`),
    [
      "A1:T2",
      "A1:T4",
      "A1:T5",
      "A1:T1·C212",
      "A1:T1·C145",
      "CMU-1-Small-Region-tumor_031.svs:T1",
      "tumor_044:T2·C88",
    ],
  );
  assert.equal(queue.rows.filter((row) => row.tag !== "bothai").length, 5);
  assert.equal(queue.rows.find((row) => row.object === "T4")?.tag, "second");
});

test("the queue is locked until Simona submits her last 8 slides", async () => {
  const queue = body(await getDisagreementQueue(rt14));
  assert.deepEqual(queue.locked, { user_id: people.SM.id, slides_left: 8 });
  const summary = await summaryOf(rt14);
  assert.equal(summary.reviews.total - summary.reviews.submitted, 13);
  assert.equal(summary.queue.resolved, 0);
});

test("objects sent to Anna reach her anonymously and her decisions resolve them", async () => {
  setFakeQueueScene(open);
  const queue = body(await getDisagreementQueue(rt14));
  const picked = queue.rows.filter((row) => ["T4", "T5", "T1·C145"].includes(row.object));
  await sendToAdjudicator(rt14, {
    adjudicator_user_id: people.AK.id,
    note: "Please look at the edges",
    objects: picked.map((row) => ({ slide_id: row.slide_id, object: row.object })),
  });
  const mine = body(await getMyAdjudication(rt14));
  assert.equal(mine.note, "Please look at the edges");
  assert.equal(mine.objects.length, 3);
  assert.equal(mine.asked_by_user_id, people.DH.id);
  assert.ok(!JSON.stringify(mine).includes(people.LM.id));
  const [first] = mine.objects;
  assert.ok(first);
  assert.equal(first.reviewers[0]?.reason, "Not tumor");
  await decideAdjudication(rt14, first.slide_id, first.object, {
    raw: "disagree",
    note: "Crush artefact, not tumor",
  });
  const decided = body(await getMyAdjudication(rt14)).objects.find(
    (item) => item.object === first.object,
  );
  assert.equal(decided?.decision, "disagree");
  assert.equal(decided?.decision_note, "Crush artefact, not tumor");
  const row = body(await getDisagreementQueue(rt14)).rows.find(
    (item) => item.object === first.object,
  );
  assert.equal(row?.state, "adjudicated");
  assert.equal(row?.decision?.raw, "disagree");
  assert.equal(row?.decision?.note, "Crush artefact, not tumor");
  const summary = await summaryOf(rt14);
  assert.deepEqual(summary.queue.by_adjudicator, [{ user_id: people.AK.id, count: 1 }]);
  assert.deepEqual(summary.queue.with_adjudicator, [{ user_id: people.AK.id, count: 2 }]);
});

test("deciding and leaving open count as resolved, and signing freezes the task", async () => {
  setFakeQueueScene({ ...defaultFakeQueueScene, stage: "resolved" });
  const summary = await summaryOf(rt14);
  assert.equal(summary.queue.resolved, 7);
  assert.equal(summary.queue.by_researcher, 2);
  assert.deepEqual(
    summary.queue.left_open.map((row) => `${row.object} on ${row.slide_label}`),
    ["T1·C212 on A1", "T1 on CMU-1-Small-Region-tumor_031.svs"],
  );
  forgetFakeSignIn();
  await assert.rejects(signOffReviewTask(rt14), /Sign in again to go on/);
  markFakeSignIn();
  const states = await signOffReviewTask(rt14);
  assert.ok(states.status === 200 && states.data.signed_off_at);
  const after = await getReviewTaskStates(rt14);
  assert.ok(after.status === 200 && after.data.signed_off_at);
  const signed = await summaryOf(rt14);
  assert.equal(signed.signature?.checksum, "sha256:8c1f…a90e");
  await startEvaluationVersion(rt14, { reason: "Measured again on deeper levels" });
  assert.equal((await summaryOf(rt14)).next_version?.version, 2);
});

test("a decision in the queue is stored next to both reviewers", async () => {
  setFakeQueueScene(open);
  const queue = body(await getDisagreementQueue(rt14));
  const t2 = queue.rows[0];
  assert.ok(t2);
  const row = body(
    await updateQueuedObject(rt14, t2.slide_id, t2.object, {
      action: "decide",
      raw: "disagree",
      note: "Past the fold",
    }),
  );
  assert.equal(row.state, "decided");
  assert.equal(row.decision?.by_user_id, people.DH.id);
  assert.equal(row.answers.length, 2);
});

test("the evaluation carries the mock's headline numbers and the retired template", async () => {
  setFakeQueueScene({ ...defaultFakeQueueScene, stage: "resolved", signed: true, retired: true });
  const evaluation = await getTaskEvaluation(rt14);
  assert.ok(evaluation.status === 200);
  assert.equal(evaluation.data.overall[0]?.sensitivity.value, 0.92);
  assert.equal(evaluation.data.mean_kappa, 0.71);
  const report = body(await getEvaluationReport(rt14));
  assert.equal(report.template.retired_on, "2026-10-14");
  assert.equal(report.confusion.counts[0]?.[0], 412);
  assert.equal(report.changes.length, 1);
});

test("a cell task's evaluation names its cell classes, not unclassified", async () => {
  const rt11 = reviewTasks.find((task) => task.code === "RT-11")?.id ?? "";
  const evaluation = await getTaskEvaluation(rt11);
  assert.ok(evaluation.status === 200);
  const classes = evaluation.data.classes.map((row) => `${row.kind} ${row.class_name}`);
  assert.deepEqual(classes, ["cell Immune", "cell Stroma"]);
  assert.deepEqual(
    evaluation.data.overall.map((row) => row.kind),
    ["region", "cell"],
  );
  assert.equal(
    evaluation.data.classes.reduce(
      (sum, row) => sum + row.true_positives + row.false_positives + row.unsure,
      0,
    ),
    30,
  );
});
