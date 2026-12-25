import assert from "node:assert/strict";
import { test } from "node:test";
import type { Me, Role } from "@parfocal/api-client";
import { mayChangeProject, mayChangeProjects } from "../src/shell/project-creation.ts";
import { holdsEditProjectsRight } from "../src/viewer/viewer-access.ts";

const personWith = (role: Role) =>
  ({ active_tenant_id: "t1", workspaces: [{ tenant_id: "t1", role }] }) as unknown as Me;

test("the first page knows the same people who may change projects as the permission table", () => {
  for (const role of ["researcher", "reviewer", "study-participant"] as const)
    assert.equal(mayChangeProjects(personWith(role)), holdsEditProjectsRight(role), role);
  assert.equal(mayChangeProjects(undefined), false);
});

test("a project is changed by its owner and only while it is not archived", () => {
  const owned = { my_role: "owner", archived_at: null } as const;
  assert.equal(mayChangeProject(personWith("researcher"), owned), true);
  assert.equal(mayChangeProject(personWith("reviewer"), owned), false);
  assert.equal(mayChangeProject(personWith("researcher"), { ...owned, my_role: "viewer" }), false);
  assert.equal(
    mayChangeProject(personWith("researcher"), { ...owned, archived_at: "2026-12-25T00:00:00Z" }),
    false,
  );
});
