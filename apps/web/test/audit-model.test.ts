import assert from "node:assert/strict";
import { test } from "node:test";
import {
  auditFileName,
  auditLabel,
  auditParams,
  auditSlideRef,
  defaultAuditFilter,
  periodTitle,
  recentActivity,
} from "../src/screens/admin/audit-model.ts";

const today = new Date(2026, 9, 15, 14, 30);

test("the default filter asks for today's events only", () => {
  assert.deepEqual(auditParams(defaultAuditFilter, today), {
    since: new Date(2026, 9, 15).toISOString(),
  });
});

test("every chosen filter becomes its query parameter", () => {
  assert.deepEqual(
    auditParams({ person: "u1", project: "p1", period: "week", group: "member." }, today),
    {
      person: "u1",
      project_id: "p1",
      action_prefix: "member.",
      since: new Date(2026, 9, 9).toISOString(),
    },
  );
});

test("any time sends no date", () => {
  assert.deepEqual(auditParams({}, today), {});
  assert.equal(periodTitle(undefined), "Any time");
  assert.equal(periodTitle("month"), "Last 30 days");
});

test("actions read as sentences and unknown ones name their area", () => {
  assert.equal(auditLabel("tenant.session-policy-changed"), "Changed the lock times");
  assert.equal(auditLabel("project.emergency-access"), "Used emergency access");
  assert.equal(auditLabel("legal-hold.placed"), "Legal hold event");
  assert.equal(auditLabel("task.withdrawn"), "Withdrew a task");
  assert.equal(auditLabel("task.deleted"), "Deleted a task");
  assert.equal(auditLabel("task.count-submitted"), "Submitted a count");
  assert.equal(auditLabel("task.count-reopened"), "Reopened a count");
  assert.equal(auditLabel("annotation.created"), "Drew a shape");
  assert.equal(auditLabel("annotation.changed"), "Changed a drawn shape");
  assert.equal(auditLabel("annotation.deleted"), "Deleted a drawn shape");
});

test("a drawn shape event names its project and slide and nothing else carries one", () => {
  const details = JSON.stringify({ slide_id: "s1", project_id: "p1", version: 2 });
  assert.deepEqual(auditSlideRef({ action: "annotation.changed", details }), {
    projectId: "p1",
    slideId: "s1",
  });
  assert.equal(auditSlideRef({ action: "slide.opened", details }), null);
  assert.equal(auditSlideRef({ action: "annotation.created", details: "not json" }), null);
  assert.equal(auditSlideRef({ action: "annotation.created", details: "{}" }), null);
});

test("the export file is named by the day", () => {
  assert.equal(auditFileName(today), "parfocal-audit-2026-10-15.json");
});

test("recent activity keeps the six newest events, newest first, without quiet ones", () => {
  const event = (minute: number, action = "member.invited") =>
    ({
      id: `e${minute}`,
      action,
      occurred_at: `2026-12-02T11:${String(minute).padStart(2, "0")}:00Z`,
    }) as Parameters<typeof recentActivity>[0][number];
  const events = [1, 2, 3, 4, 5, 6, 7, 8].map((minute) => event(minute));
  events.push(event(9, "slide.opened"));
  assert.deepEqual(
    recentActivity(events).map((item) => item.id),
    ["e8", "e7", "e6", "e5", "e4", "e3"],
  );
});
