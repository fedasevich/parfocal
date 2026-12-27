import assert from "node:assert/strict";
import { after, afterEach, before, beforeEach, test } from "node:test";
import { setupServer } from "msw/node";
import {
  fakeApiHandlers,
  finishedCountTaskId,
  ownCountTaskId,
  resetFakeTaskCounts,
  setFakeCountRefusal,
  setFakeView,
  togetherCountTaskId,
} from "../src/fake/index.ts";
import { people } from "../src/fake/scenario.ts";
import {
  ApiError,
  addCountEdit,
  changeTaskCount,
  changeTaskCountMarks,
  createReviewTask,
  deleteReviewTask,
  getCountAgreement,
  getCountedCell,
  getReviewTask,
  getReviewTaskDeletion,
  getReviewTaskStates,
  getTaskCount,
  getTaskCountTable,
  listCountEdits,
  listFinishedCounts,
  listMyReviewTasks,
  listTaskCountMarks,
  type MyTask,
  type ReviewTaskDetail,
  removeCountEdit,
  reopenTaskCount,
  restoreReviewTask,
  submitTaskCount,
  type TaskDeletion,
  withdrawReviewTask,
} from "../src/index.ts";

const slideId = "00000000-0000-4000-8005-000000000001";
const setId = "00000000-0000-4000-8006-000000000002";
const server = setupServer(...fakeApiHandlers("all"));
const as = (viewer: "LM" | "SM" | "DH" | "AK") => setFakeView({ viewer, firstWeek: false });
const outline = [10, 10, 20, 10, 20, 20];

let patchedFetch: typeof fetch;

type Success<Response> = Response extends { status: 200 | 201 | 202; data: infer Data }
  ? Data
  : never;

const body = async <Response extends { status: number; data: unknown }>(
  work: Promise<Response>,
): Promise<Success<Response>> => (await work).data as Success<Response>;

const code = async (work: Promise<unknown>) => {
  try {
    await work;
    return null;
  } catch (error) {
    return error instanceof ApiError ? error.problem?.code : String(error);
  }
};

before(() => {
  server.listen({ onUnhandledFrame: "error" });
  patchedFetch = globalThis.fetch;
  globalThis.fetch = (input, init) =>
    patchedFetch(new URL(input instanceof Request ? input.url : input, "http://app.test"), init);
});

after(() => {
  globalThis.fetch = patchedFetch;
  server.close();
});

beforeEach(() => {
  as("DH");
});

afterEach(() => {
  resetFakeTaskCounts();
  as("LM");
});

test("a shared count takes marks, a cutoff and edits, and the table follows", async () => {
  const before = await body(getTaskCount(togetherCountTaskId, slideId));
  assert.equal(before.way, "together");
  assert.equal(before.can_change, true);
  assert.equal(before.can_lock, true);
  const cell = await body(getCountedCell(togetherCountTaskId, slideId, 4));
  assert.deepEqual([cell.mark, cell.marked_by], ["positive", people.SM.id]);
  await changeTaskCountMarks(togetherCountTaskId, slideId, {
    marks: [{ cell: 4, mark: "negative" }],
  });
  const marks = await body(listTaskCountMarks(togetherCountTaskId, slideId));
  assert.ok(marks.negative.includes(4));
  await changeTaskCount(togetherCountTaskId, slideId, {
    revision: before.count.revision,
    rules: { cutoffs: [0.4], undefined: 0 },
  });
  const table = await body(getTaskCountTable(togetherCountTaskId, slideId));
  const merged = await body(
    addCountEdit(togetherCountTaskId, slideId, {
      kind: "merge",
      outline,
      hides: [100, 101],
      state: "positive",
    }),
  );
  const after = await body(getTaskCountTable(togetherCountTaskId, slideId));
  const total = (row: typeof table.whole) => row.positive + row.negative + row.left_out;
  assert.equal(total(after.whole), total(table.whole) - 1);
  await listCountEdits(togetherCountTaskId, slideId);
  const edits = await body(listCountEdits(togetherCountTaskId, slideId));
  assert.equal(typeof edits[0]?.darkness, "number");
  await removeCountEdit(togetherCountTaskId, slideId, merged.id);
  assert.deepEqual(await body(getTaskCountTable(togetherCountTaskId, slideId)), table);
});

test("a stale save and a failed save are refused", async () => {
  setFakeCountRefusal("stale");
  const change = { revision: 1, rules: { cutoffs: [0.4] } };
  assert.equal(
    await code(changeTaskCount(togetherCountTaskId, slideId, change)),
    "stain-count-changed",
  );
  const now = await body(getTaskCount(togetherCountTaskId, slideId));
  assert.equal(now.count.changed_by_user_id, people.SM.id);
  setFakeCountRefusal("failed");
  assert.equal(await code(submitTaskCount(togetherCountTaskId, slideId, {})), "server-error");
});

test("submitting a shared count locks it for everyone until an owner opens it", async () => {
  await submitTaskCount(togetherCountTaskId, slideId, { not_countable: "The stain failed" });
  as("LM");
  const told = await body(getTaskCount(togetherCountTaskId, slideId));
  assert.deepEqual(
    [told.can_change, told.submitted_by, told.not_countable, told.waiting_for],
    [false, people.DH.id, "The stain failed", []],
  );
  const states = await body(getReviewTaskStates(togetherCountTaskId));
  assert.equal(states.slides[0]?.state, "submitted");
  assert.equal(await code(reopenTaskCount(togetherCountTaskId, slideId)), "project-owners-only");
  as("DH");
  const open = await body(reopenTaskCount(togetherCountTaskId, slideId));
  assert.deepEqual([open.submitted_at, open.can_change], [null, true]);
});

test("own counts stay hidden until everyone has submitted", async () => {
  const mine = await body(getTaskCount(ownCountTaskId, slideId));
  assert.equal(mine.count.revision, 0);
  assert.deepEqual(mine.waiting_for.toSorted(), [people.LM.id, people.DH.id].toSorted());
  const simona = { user_id: people.SM.id };
  assert.equal(
    await code(listTaskCountMarks(ownCountTaskId, slideId, simona)),
    "other-count-hidden",
  );
  assert.equal(await code(getCountAgreement(ownCountTaskId, slideId)), "counts-still-open");
  await submitTaskCount(ownCountTaskId, slideId, {});
  as("LM");
  await submitTaskCount(ownCountTaskId, slideId, {});
  assert.ok((await body(listTaskCountMarks(ownCountTaskId, slideId, simona))).positive.length);
});

test("a finished task has an agreement, a file and a place in the viewer", async () => {
  const agreement = await body(getCountAgreement(finishedCountTaskId, slideId));
  assert.equal(agreement.people.length, 3);
  assert.equal(agreement.pairs.length, 3);
  assert.ok((agreement.pairs[0]?.doubtful.cells ?? 0) < (agreement.pairs[0]?.all.cells ?? 0));
  const file = await fetch(
    `/api/review-tasks/${finishedCountTaskId}/slides/${slideId}/count/table.csv`,
  );
  const text = await file.text();
  assert.ok(text.includes("Lenka Malá") && text.includes("Simona Marková"));
  assert.deepEqual(await body(listFinishedCounts(setId)), []);
  await submitTaskCount(ownCountTaskId, slideId, {});
  assert.equal((await body(listFinishedCounts(setId))).length, 3);
});

test("a counting task made in the form can be opened and listed", async () => {
  const projectId = "00000000-0000-4000-8003-000000000007";
  const made = await body(
    createReviewTask(projectId, {
      name: "Hotspot count",
      kind: "count",
      count: { way: "own", cutoff: 0.25, undefined: 0.03 },
      split: "everyone",
      slide_ids: [slideId],
      result_sets: [{ slide_id: slideId, result_set_id: setId }],
      reviewer_ids: [people.DH.id],
      only_inside: ["ROI 1"],
    }),
  );
  const task = await body(getReviewTask(made.id));
  assert.deepEqual(task.count, { way: "own", cutoff: 0.25, undefined: 0.03, started: false });
  assert.deepEqual((await body(getTaskCount(made.id, slideId))).count.rules.cutoffs, [0.25]);
  const listed = (await body(listMyReviewTasks())).find((item) => item.id === made.id);
  assert.equal(listed?.kind, "count");
});

test("a counting task can be withdrawn, restored and deleted", async () => {
  as("DH");
  const taskId = togetherCountTaskId;
  assert.equal(((await getReviewTaskDeletion(taskId)).data as TaskDeletion).slides, 2);
  await withdrawReviewTask(taskId);
  assert.notEqual(((await getReviewTask(taskId)).data as ReviewTaskDetail).withdrawn_at, null);
  const refused = await submitTaskCount(taskId, slideId, {}).catch((error: unknown) => error);
  assert.equal((refused as ApiError).problem?.code, "task-withdrawn");
  await restoreReviewTask(taskId);
  assert.equal(((await getReviewTask(taskId)).data as ReviewTaskDetail).withdrawn_at, null);
  await deleteReviewTask(taskId);
  const mine = (await listMyReviewTasks()).data as MyTask[];
  assert.equal(
    mine.some((task) => task.id === taskId),
    false,
  );
});
