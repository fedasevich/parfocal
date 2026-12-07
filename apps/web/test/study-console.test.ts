import assert from "node:assert/strict";
import { test } from "node:test";
import {
  consoleRows,
  isRound5Set,
  replayTasks,
  sessionState,
  tasksDone,
} from "../src/study/console-model.ts";
import { pilotTasks, round5Tasks, type StudySession } from "../src/study/study-model.ts";
import type { ServerSession } from "../src/study/study-results.ts";
import {
  documentHtml,
  type Frame,
  inlineHead,
  linkHrefs,
  pointerTrail,
  screenAt,
  spanAt,
  type TraceEvent,
  taskSpans,
} from "../src/study/trace/trace-model.ts";
import { createRecorder, type FrameTools } from "../src/study/trace/trace-recorder.ts";

const record = (index: number, success = true) => {
  const task = round5Tasks[index];
  if (task === undefined) throw new Error("no such task");
  return {
    id: task.id,
    idx: index,
    title: task.title,
    goal: task.instruction,
    success,
    durationMs: 1000,
    clicks: 1,
    deadClicks: 0,
    blocked: 0,
    keys: 0,
    wheels: 0,
    seq: 5,
    notes: {},
    reason: null,
    endedAt: 1,
  };
};

const session = (tasks: number, finished = false): StudySession => ({
  id: "s-1",
  round: 1,
  participant: "P-AAAA",
  startedAt: 0,
  results: [],
  blocks: [],
  tasks: Array.from({ length: tasks }, (_, index) => record(index, index !== 1)),
  ...(finished ? { final: { sus: [], susScore: null, open: {}, changes: [], finishedAt: 9 } } : {}),
});

const server = (
  key: string,
  participant: string,
  stored: StudySession | undefined,
  updatedAt: string,
  dryRun = false,
): ServerSession => ({
  key,
  participant,
  round: 1,
  dryRun,
  session: stored,
  traceParts: 3,
  updatedAt,
});

test("the round 5 set is the 10 round 5 tasks in order, and an old pilot set is not", () => {
  assert.equal(isRound5Set(round5Tasks), true);
  assert.equal(isRound5Set(pilotTasks), false);
  assert.equal(isRound5Set([...round5Tasks].reverse()), false);
});

test("a participant row counts the task records done and says in progress, done or dry run", () => {
  assert.equal(tasksDone(session(2)), 2);
  assert.equal(tasksDone(undefined), 0);
  assert.equal(sessionState(server("a", "P-A", session(2), "2026-12-02T10:00:00Z")), "in-progress");
  assert.equal(sessionState(server("a", "P-A", session(10, true), "2026-12-02T10:00:00Z")), "done");
  assert.equal(
    sessionState(server("a", "P-A", session(10, true), "2026-12-02T10:00:00Z", true)),
    "dry-run",
  );

  const rows = consoleRows(
    [
      server("old", "P-A", session(1), "2026-12-02T09:00:00Z"),
      server("new", "P-B", session(3), "2026-12-02T11:00:00Z"),
    ],
    [
      { code: "P-B", state: "joined", expires_at: "2026-12-03T00:00:00Z" },
      { code: "P-C", state: "waiting", expires_at: "2026-12-03T00:00:00Z" },
    ],
    round5Tasks.length,
  );
  assert.deepEqual(
    rows.map((row) => [row.code, row.state, row.done, row.total]),
    [
      ["P-B", "in-progress", 3, 10],
      ["P-A", "in-progress", 1, 10],
      ["P-C", "link-waiting", 0, 10],
    ],
  );
  assert.deepEqual(rows[0]?.outcomes, ["done", "gave-up", "done"]);
});

const mark = (t: number, taskId: string, edge: "start" | "end"): TraceEvent => ({
  t,
  k: "task",
  taskId,
  edge,
  ...(edge === "end" ? { outcome: "done" } : {}),
});

test("replay steps are the session's own round 5 tasks with their goals, one per task", () => {
  const first = round5Tasks[0];
  const second = round5Tasks[1];
  if (first === undefined || second === undefined) throw new Error("no tasks");
  const events: TraceEvent[] = [
    { t: 0, k: "load", path: "/study", reload: false, w: 1280, h: 800, head: [] },
    mark(100, first.id, "start"),
    mark(900, first.id, "end"),
    mark(1000, second.id, "start"),
    { t: 1500, k: "load", path: "/projects/p", reload: true, w: 1280, h: 800, head: [] },
    mark(1600, second.id, "start"),
    mark(2000, second.id, "end"),
  ];
  const steps = replayTasks(events, session(2), pilotTasks);
  assert.deepEqual(
    steps.map((step) => [step.number, step.taskId, step.goal]),
    [
      [1, first.id, first.instruction],
      [2, second.id, second.instruction],
    ],
  );
  assert.equal(steps[1]?.span.from, 1000);
  assert.equal(steps[1]?.span.to, 2000);
  const spans = steps.map((step) => step.span);
  assert.equal(spanAt(spans, 50), -1);
  assert.equal(spanAt(spans, 500), 0);
  assert.equal(spanAt(spans, 1700), 1);
  assert.equal(taskSpans(events).length, 3);
});

const frame: Frame = {
  body: ["body", {}, ["Task 1 of 10"]],
  rootAttrs: {},
  scrollX: 0,
  scrollY: 0,
};

test("a frame is drawn with the head sent after the load, else with the viewer's own styles", () => {
  const events: TraceEvent[] = [
    { t: 0, k: "load", path: "/study", reload: false, w: 1280, h: 800, head: [] },
    { t: 10, k: "head", head: ['<link rel="stylesheet" href="/assets/app.css">'] },
    { t: 10, k: "frame", frame },
  ];
  const styled = documentHtml(screenAt(events, 20), "http://x");
  assert.ok(styled.includes("/assets/app.css"));
  assert.ok(styled.includes("Task 1 of 10"));

  const old = events.filter((event) => event.k !== "head");
  const bare = documentHtml(screenAt(old, 20), "http://x");
  assert.ok(!bare.includes("stylesheet"));
  const fallback = documentHtml(screenAt(old, 20), "http://x", ["<style>.own{}</style>"]);
  assert.ok(fallback.includes("<style>.own{}</style>"));
});

test("the recorder sends the head with the first frame when the frame tools load late", async () => {
  const pushed: TraceEvent[] = [];
  const timers: (() => void)[] = [];
  Object.assign(globalThis, {
    window: {
      setInterval: () => 0,
      clearInterval: () => undefined,
      setTimeout: (run: () => void) => {
        timers.push(run);
        return 0;
      },
      clearTimeout: () => undefined,
    },
  });
  let tools: FrameTools | undefined;
  const doc = {
    documentElement: {},
    addEventListener: () => undefined,
  };
  const win = {
    closed: false,
    document: doc,
    location: { pathname: "/study", search: "" },
    innerWidth: 1280,
    innerHeight: 800,
    performance: { getEntriesByType: () => [] },
    MutationObserver: class {
      observe() {}
      disconnect() {}
    },
  };
  const recorder = createRecorder({
    batcher: { push: (event) => pushed.push(event), flush: async () => {}, stop: async () => {} },
    now: () => 5,
    frames: () => tools,
  });
  recorder.attach(win as unknown as Window);
  const load = pushed.find((event) => event.k === "load");
  assert.deepEqual(load?.k === "load" ? load.head : undefined, []);
  let key = "a.css:0";
  tools = {
    captureFrame: () => frame,
    captureHead: () => [`<style>${key}</style>`],
    headKey: () => key,
  };
  for (const run of timers) run();
  const kinds = pushed.map((event) => event.k);
  assert.deepEqual(kinds, ["load", "head", "frame"]);
  recorder.mark("t1", "end");
  assert.equal(pushed.filter((event) => event.k === "head").length, 1);
  key = "a.css:1|b.css:1";
  recorder.mark("t2", "end");
  const heads = pushed.flatMap((event) => (event.k === "head" ? [event.head] : []));
  assert.deepEqual(heads.at(-1), ["<style>a.css:1|b.css:1</style>"]);
  assert.equal(heads.length, 2);
  await recorder.stop();
  Reflect.deleteProperty(globalThis, "window");
});

test("a recorded stylesheet link is inlined from the viewer CSS, else from its own CSS", () => {
  const events: TraceEvent[] = [
    { t: 0, k: "load", path: "/study", reload: false, w: 1280, h: 800, head: [] },
    {
      t: 10,
      k: "head",
      head: [
        "<style>.boot{}</style>",
        '<link rel="stylesheet" href="https://app.test/assets/index-old.css">',
        '<link rel="stylesheet" href="https://app.test/assets/index-new.css">',
      ],
    },
  ];
  assert.deepEqual(linkHrefs(events), [
    "https://app.test/assets/index-old.css",
    "https://app.test/assets/index-new.css",
  ]);
  const head = events[1]?.k === "head" ? events[1].head : [];
  const styles = new Map([["https://app.test/assets/index-new.css", ".new{}"]]);
  assert.deepEqual(inlineHead(head, styles, ".own{}"), [
    "<style>.boot{}</style>",
    '<style data-href="https://app.test/assets/index-old.css">.own{}</style>',
    '<style data-href="https://app.test/assets/index-new.css">.new{}</style>',
  ]);
});

test("the pointer trail keeps the moves and clicks inside its window", () => {
  const events: TraceEvent[] = [
    { t: 1000, k: "load", path: "/study", reload: false, w: 1280, h: 800, head: [] },
    { t: 1100, k: "move", x: 1, y: 1 },
    { t: 2000, k: "move", x: 2, y: 2 },
    { t: 2500, k: "mutation" },
    {
      t: 3000,
      k: "click",
      x: 3,
      y: 3,
      target: "button",
      interactive: true,
    },
    { t: 6000, k: "move", x: 4, y: 4 },
  ];
  assert.deepEqual(
    pointerTrail(events, 500, 2000).map((point) => [point.x, point.click]),
    [
      [2, false],
      [3, true],
    ],
  );
  assert.equal(pointerTrail(events, 0, 5000).length, 4);
});
