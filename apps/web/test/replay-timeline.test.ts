import assert from "node:assert/strict";
import { test } from "node:test";
import { replayTasks } from "../src/study/console-model.ts";
import { openRecording } from "../src/study/trace/open-recording.ts";
import { createPictureCache } from "../src/study/trace/picture-cache.ts";
import { slideFrameBudget } from "../src/study/trace/slide-budget.ts";
import {
  marksAt,
  partsAhead,
  pictureMarks,
  picturesStopped,
  stoppedAt,
  withoutPictures,
} from "../src/study/trace/slide-frames.ts";
import {
  clockText,
  idleStretches,
  keysAt,
  namedGaps,
  segmentAt,
  segmentsOf,
  skipIdle,
  timeTicks,
} from "../src/study/trace/timeline-model.ts";
import { slideInView, type TraceEvent } from "../src/study/trace/trace-model.ts";
import { createBatcher, memorySink } from "../src/study/trace/trace-store.ts";

const events: TraceEvent[] = [
  { t: 1000, k: "load", path: "/slides/s1", reload: false, w: 100, h: 100, head: [] },
  { t: 2000, k: "task", taskId: "t1", edge: "start" },
  { t: 2500, k: "key", key: "g" },
  { t: 5000, k: "task", taskId: "t1", edge: "end", outcome: "done" },
  { t: 8000, k: "task", taskId: "t2", edge: "start" },
  { t: 28_000, k: "click", x: 1, y: 1, target: "button", interactive: true },
  { t: 29_000, k: "task", taskId: "t2", edge: "end", outcome: "gave-up" },
];

test("the timeline names the time between tasks and never keeps the previous task", () => {
  const segments = segmentsOf(replayTasks(events, undefined), 30_000);
  assert.deepEqual(
    segments.map((segment) => [
      segment.from,
      segment.to,
      segment.task?.taskId ?? [segment.before?.taskId, segment.after?.taskId],
    ]),
    [
      [0, 1000, [undefined, "t1"]],
      [1000, 4000, "t1"],
      [4000, 7000, ["t1", "t2"]],
      [7000, 28_000, "t2"],
      [28_000, 30_000, ["t2", undefined]],
    ],
  );
  assert.equal(segmentAt(segments, 4000)?.task, undefined);
  assert.equal(segmentAt(segments, 7000)?.task?.taskId, "t2");
  assert.equal(segmentAt(segments, 30_000)?.before?.taskId, "t2");
});

test("idle time is skipped to just before the next action", () => {
  const idle = idleStretches(events, 28_000);
  assert.deepEqual(idle, [{ from: 8000, to: 26_000 }]);
  assert.equal(skipIdle(idle, 9000), 26_000);
  assert.equal(skipIdle(idle, 7999), 7999);
  assert.equal(skipIdle(idle, 26_000), 26_000);
});

test("a pressed key shows for a moment and time reads as minutes and seconds", () => {
  assert.deepEqual(
    keysAt(events, 1600).map((entry) => entry.key),
    ["g"],
  );
  assert.equal(keysAt(events, 1400).length, 0);
  assert.equal(keysAt(events, 2600).length, 0);
  assert.equal(clockText(0), "0:00");
  assert.equal(clockText(605_900), "10:05");
});

const slideEvent = (t: number, id: number, base64: string): TraceEvent => ({
  t,
  k: "screen",
  event: {
    type: 3,
    timestamp: t,
    data: {
      source: 9,
      id,
      commands: [
        { property: "clearRect", args: [0, 0, 1, 1] },
        {
          property: "drawImage",
          args: [{ rr_type: "ImageBitmap", args: [{ type: "image/webp", data: [{ base64 }] }] }],
        },
      ],
    },
  },
});

const load = (t: number): TraceEvent => ({
  t,
  k: "load",
  path: "/a",
  reload: false,
  w: 1,
  h: 1,
  head: [],
});

async function* each<T>(entries: readonly T[]) {
  for (const entry of entries) yield await Promise.resolve(entry);
}

const settled = () => new Promise((resolve) => setTimeout(resolve, 5));

test("the slide picture at a time is the latest one of the same page load", () => {
  const { events } = withoutPictures({
    sessionId: "s",
    index: 4,
    events: [
      load(0),
      slideEvent(100, 7, "one"),
      slideEvent(200, 7, "two"),
      slideEvent(500, 9, "three"),
    ],
  });
  const marks = pictureMarks(events);
  const shown = (time: number) => marksAt(marks, [0, 400], time).map(({ part, n }) => [part, n]);
  assert.deepEqual(shown(50), []);
  assert.deepEqual(shown(150), [[4, 0]]);
  assert.deepEqual(shown(399), [[4, 1]]);
  assert.deepEqual(shown(450), []);
  assert.deepEqual(shown(900), [[4, 2]]);
});

test("pictures go to their own parts and the log names each of them", async () => {
  const sink = memorySink();
  const batcher = createBatcher("s", sink, () => () => undefined);
  batcher.push(load(0));
  batcher.push(slideEvent(1000, 7, "a".repeat(600_000)));
  batcher.push(slideEvent(2000, 7, "b".repeat(600_000)));
  batcher.push({ t: 3000, k: "move", x: 1, y: 2 });
  await batcher.stop();
  assert.deepEqual(
    sink.batches.map((batch) => [batch.index, batch.pictures ?? false, batch.events.length]),
    [
      [0, true, 1],
      [1, true, 1],
      [2, false, 4],
    ],
  );
  const opened = await openRecording({
    pages: () => each(sink.batches),
    loadPart: () => Promise.resolve([]),
  });
  assert.equal(JSON.stringify(opened.events).includes("aaaa"), false);
  assert.deepEqual(pictureMarks(opened.events), [
    { at: 1000, canvas: 7, part: 0, n: 0 },
    { at: 2000, canvas: 7, part: 1, n: 0 },
  ]);
});

test("a recording with pictures inside its log parts opens without holding them", async () => {
  const old = [
    { sessionId: "s", index: 3, events: [load(0), slideEvent(1000, 7, "aaaa")] },
    { sessionId: "s", index: 9, events: [slideEvent(2000, 7, "bbbb")] },
  ];
  const { events } = await openRecording({
    pages: () => each(old),
    loadPart: () => Promise.resolve([]),
  });
  assert.deepEqual(
    pictureMarks(events).map(({ at, part, n }) => [at, part, n]),
    [
      [1000, 3, 0],
      [2000, 9, 0],
    ],
  );
  assert.equal(JSON.stringify(events).includes("base64"), false);
});

test("the picture limit holds ninety minutes and leaves one mark where it stops", () => {
  const bytesAMinute = 2_310_000;
  const picture = "a".repeat(Math.ceil((bytesAMinute * 4) / 3 / 60));
  const fits = slideFrameBudget();
  const screenOf = (t: number) => {
    const event = slideEvent(t, 7, picture);
    if (event.k !== "screen") throw new Error("Not a screen event");
    return event.event;
  };
  const kept = Array.from({ length: 90 * 60 }, (_, second) => fits(screenOf(second * 1000)));
  assert.equal(
    kept.every((event) => event?.type === 3),
    true,
  );
  const small = slideFrameBudget(2 * JSON.stringify(screenOf(0)).length);
  const out = [1, 2, 3, 4].map((t) => small(screenOf(t)));
  assert.deepEqual(
    out.map((event) => event?.type),
    [3, 3, 5, undefined],
  );
  const stop = out[2];
  if (stop === undefined) throw new Error("No mark");
  const stops = picturesStopped([load(0), { t: 3, k: "screen", event: stop }]);
  assert.deepEqual(stops, [3]);
  assert.equal(stoppedAt(stops, [0, 10], 2), false);
  assert.equal(stoppedAt(stops, [0, 10], 4), true);
  assert.equal(stoppedAt(stops, [0, 10], 11), false);
});

test("the picture cache stays under its limit, loads what is asked and never gives another picture", async () => {
  const limit = 5000;
  const loaded: number[] = [];
  const cache = createPictureCache({
    limit,
    changed: () => undefined,
    load: (part) => {
      loaded.push(part);
      return Promise.resolve([slideEvent(part, 7, btoa(String(part).padStart(1000, "0")))]);
    },
  });
  const mark = (part: number) => ({ at: part, canvas: 7, part, n: 0 });
  for (let part = 0; part < 200; part += 1) {
    cache.want([part]);
    assert.equal(cache.picture(mark(part)).state, "loading");
    await settled();
    const found = cache.picture(mark(part));
    assert.equal(found.state === "ready" && Number(await found.picture.text()), part);
    assert.ok(cache.bytes() <= limit);
  }
  assert.equal(loaded.length, 200);
  assert.equal(cache.picture(mark(0)).state, "loading");
});

test("a picture part that fails is named missing and asked again later", async () => {
  let clock = 0;
  let broken = true;
  const cache = createPictureCache({
    changed: () => undefined,
    now: () => clock,
    load: () =>
      broken
        ? Promise.reject(new Error("offline"))
        : Promise.resolve([slideEvent(0, 7, btoa("ok"))]),
  });
  const mark = { at: 0, canvas: 7, part: 1, n: 0 };
  cache.want([1]);
  await settled();
  assert.equal(cache.picture(mark).state, "missing");
  broken = false;
  clock = 5000;
  cache.want([1]);
  await settled();
  assert.equal(cache.picture(mark).state, "ready");
});

test("the parts read ahead are the next ones only", () => {
  const marks = [0, 1, 2, 3, 4].map((part) => ({ at: part * 1000, canvas: 7, part, n: 0 }));
  assert.deepEqual(partsAhead(marks, 1000, 2500, 4), [2, 3]);
  assert.deepEqual(partsAhead(marks, 0, 60_000, 2), [1, 2]);
});

test("the time axis has round steps and every gap has its own letter", () => {
  assert.deepEqual(
    timeTicks(120_000),
    [0, 15, 30, 45, 60, 75, 90, 105, 120].map((s) => s * 1000),
  );
  assert.equal(timeTicks(5_400_000).length, 10);
  assert.deepEqual(timeTicks(0), [0]);
  const gap = { from: 0, to: 1, task: undefined, before: undefined, after: undefined };
  const letters = namedGaps(Array.from({ length: 28 }, () => gap)).map((entry) => entry.letter);
  assert.deepEqual([letters[0], letters[25], letters[26], letters[27]], ["A", "Z", "AA", "AB"]);
});

test("the slide map is gone once the participant leaves the slide", () => {
  const camera = { slide: "s1", x: 1, y: 1, zoom: 0, w: 10, h: 10, vw: 5, vh: 5 };
  const walk: TraceEvent[] = [
    { t: 0, k: "load", path: "/slides/s1", reload: false, w: 1, h: 1, head: [] },
    { t: 10, k: "camera", ...camera },
    { t: 20, k: "route", path: "/projects" },
  ];
  assert.deepEqual(slideInView(walk, 15), camera);
  assert.equal(slideInView(walk, 25), undefined);
});
