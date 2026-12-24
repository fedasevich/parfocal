import assert from "node:assert/strict";
import { test } from "node:test";
import { replayTasks } from "../src/study/console-model.ts";
import { framesAt, slideFrames } from "../src/study/trace/slide-frames.ts";
import {
  clockText,
  idleStretches,
  keysAt,
  segmentAt,
  segmentsOf,
  skipIdle,
} from "../src/study/trace/timeline-model.ts";
import { slideInView, type TraceEvent } from "../src/study/trace/trace-model.ts";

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

test("the slide frame at a time is the latest one of the same page load", () => {
  const frames = slideFrames([
    { t: 0, k: "load", path: "/a", reload: false, w: 1, h: 1, head: [] },
    slideEvent(100, 7, "one"),
    slideEvent(200, 7, "two"),
    slideEvent(500, 9, "three"),
  ]);
  const shown = (time: number) => framesAt(frames, [0, 400], time).map((frame) => frame.base64);
  assert.deepEqual(shown(50), []);
  assert.deepEqual(shown(150), ["one"]);
  assert.deepEqual(shown(399), ["two"]);
  assert.deepEqual(shown(450), []);
  assert.deepEqual(shown(900), ["three"]);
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
