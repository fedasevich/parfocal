import assert from "node:assert/strict";
import { test } from "node:test";
import {
  computeKpis,
  estimateErrors,
  formatKpiValue,
  type KpiEvent,
} from "../src/screens/kpi/kpi-model.ts";
import { eventSink } from "../src/telemetry/events.ts";
import { createTaskTimer } from "../src/telemetry/task-timer.ts";

const subjectId = "case-00000001";

function recorder(optedOut = false) {
  const seen: { name: string; properties: Record<string, unknown> }[] = [];
  const sink = eventSink(
    {
      capture: (name: string, properties: Record<string, unknown>) =>
        void seen.push({ name, properties }),
    },
    () => optedOut,
  );
  const clock = { at: 0 };
  const timer = createTaskTimer(sink, () => clock.at);
  const advance = (ms: number) => {
    clock.at += ms;
  };
  return { seen, timer, advance };
}

test("a finished task reports its duration and the estimate comparison", () => {
  const { seen, timer, advance } = recorder();
  timer.start("review", subjectId);
  advance(600_000);
  timer.finish("review", subjectId, 720_000);
  assert.deepEqual(
    seen.map((event) => event.name),
    ["task_started", "task_finished", "reading_time_compared"],
  );
  assert.equal(seen[1]?.properties["duration_ms"], 600_000);
  assert.equal(seen[2]?.properties["estimated_ms"], 720_000);
});

test("an abandoned task reports its duration and a finish without a start reports nothing", () => {
  const { seen, timer, advance } = recorder();
  timer.finish("report", subjectId);
  timer.start("report", subjectId);
  advance(5_000);
  timer.abandon("report", subjectId);
  assert.deepEqual(
    seen.map((event) => event.name),
    ["task_started", "task_abandoned"],
  );
  assert.equal(seen[1]?.properties["duration_ms"], 5_000);
});

test("area, cell and chrome measurements are ids and counts only", () => {
  const { seen, timer, advance } = recorder();
  timer.areaEntered();
  advance(30_000);
  timer.areaLeft("viewer");
  timer.cellShown();
  advance(7_000);
  timer.cellDecided("slide-00000001");
  timer.chromeMeasured("viewer", 0.3333);
  assert.equal(seen.length, 3);
  assert.equal(seen[2]?.properties["coverage_permille"], 333);
});

test("nothing is recorded after the analytics opt-out", () => {
  const { seen, timer, advance } = recorder(true);
  timer.start("review", subjectId);
  advance(1_000);
  timer.finish("review", subjectId, 2_000);
  timer.areaEntered();
  timer.areaLeft("viewer");
  assert.equal(seen.length, 0);
});

test("every measure is filled and judged against the kit targets", () => {
  const kpis = computeKpis([
    { name: "task_finished", task_kind: "review", duration_ms: 12 * 60_000 },
    { name: "area_time_recorded", area: "viewer", duration_ms: 11 * 60_000 },
    { name: "cell_review_timed", duration_ms: 7_000 },
    { name: "chrome_coverage_measured", area: "viewer", coverage_permille: 320 },
    {
      name: "reading_time_compared",
      task_kind: "review",
      estimated_ms: 12 * 60_000,
      duration_ms: 11 * 60_000,
    },
  ]);
  assert.ok(kpis.every((kpi) => kpi.samples > 0 && kpi.median !== null));
  assert.equal(kpis.find((kpi) => kpi.key === "review")?.target?.limit, 15);
  assert.equal(kpis.find((kpi) => kpi.key === "review")?.met, true);
  assert.equal(kpis.find((kpi) => kpi.key === "chrome")?.met, true);
  assert.equal(kpis.find((kpi) => kpi.key === "cell")?.met, null);
});

test("a slow median is over target and an empty measure has no median", () => {
  const slow: KpiEvent[] = [
    { name: "task_finished", task_kind: "review", duration_ms: 20 * 60_000 },
  ];
  const kpis = computeKpis(slow);
  assert.equal(kpis.find((kpi) => kpi.key === "review")?.met, false);
  assert.equal(kpis.find((kpi) => kpi.key === "cell")?.median, null);
});

test("estimate error is the share the actual time is off by", () => {
  const errors = estimateErrors([
    {
      name: "reading_time_compared",
      task_kind: "review",
      estimated_ms: 10_000,
      duration_ms: 12_000,
    },
  ]);
  assert.deepEqual(errors, [20]);
});

test("short times read in seconds instead of a fraction of a minute", () => {
  assert.equal(formatKpiValue(0, "minutes"), "under 6 s");
  assert.equal(formatKpiValue(0.1, "minutes"), "6 s");
  assert.equal(formatKpiValue(0.6, "minutes"), "36 s");
  assert.equal(formatKpiValue(15, "minutes"), "15 min");
  assert.equal(formatKpiValue(null, "minutes"), "No data");
  assert.equal(formatKpiValue(35, "percent"), "35%");
});
