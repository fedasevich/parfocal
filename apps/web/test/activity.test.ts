import assert from "node:assert/strict";
import { test } from "node:test";
import type { InboxItem } from "@parfocal/api-client";
import { inFilter, isNotificationsQuery, kindIcons, newestFirst } from "../src/shell/activity.ts";
import { isWorklistQuery } from "../src/worklist-live/worklist-events.ts";

const item = (id: string, kind: string, createdAt: string, read = false) =>
  ({ id, kind, created_at: createdAt, read, payload: {} }) as unknown as InboxItem;

const seeded = [
  item("a", "mention", "2026-11-14T08:00:00Z"),
  item("b", "reply", "2026-11-14T09:00:00Z", true),
  item("c", "model-run-finished", "2026-11-14T10:00:00Z"),
  item("d", "upload-done", "2026-11-14T07:00:00Z"),
  item("e", "task-signed-off", "2026-11-14T11:00:00Z"),
  item("f", "task-assigned", "2026-11-13T11:00:00Z"),
];

test("mentions keeps mentions and replies only", () => {
  assert.deepEqual(
    seeded.filter((entry) => inFilter(entry, "mentions")).map((entry) => entry.id),
    ["a", "b"],
  );
});

test("jobs keeps model runs and imports only", () => {
  assert.deepEqual(
    seeded.filter((entry) => inFilter(entry, "jobs")).map((entry) => entry.id),
    ["c", "d"],
  );
});

test("activity lists the newest event first", () => {
  assert.deepEqual(
    newestFirst(seeded).map((entry) => entry.id),
    ["e", "c", "b", "a", "d", "f"],
  );
});

test("a worklist change refreshes every notifications query", () => {
  assert.equal(isNotificationsQuery(["/api/me/notifications"]), true);
  assert.equal(isNotificationsQuery(["/api/me/notifications/counts"]), true);
  assert.equal(isNotificationsQuery(["/api/me/home"]), false);
  assert.equal(isWorklistQuery(["/api/me/notifications"]), true);
  assert.equal(isWorklistQuery(["/api/me/notifications/counts"]), true);
  assert.equal(isWorklistQuery(["/api/me/home"]), true);
  assert.equal(isWorklistQuery(["/api/projects"]), false);
});

test("a connected source that went down shows a warning line", () => {
  assert.equal(kindIcons["integration-down"], "warn");
  assert.equal(inFilter({ kind: "integration-down" }, "all"), true);
});
