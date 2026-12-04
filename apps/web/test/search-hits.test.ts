import assert from "node:assert/strict";
import { test } from "node:test";
import type { SearchHit } from "@parfocal/api-client";
import { hitGroups, hitHref, searchScopes } from "../src/shell/search-hits.ts";

const project = { id: "p1", code: "P01", name: "Study" };

test("a folder hit opens the project page with that folder in view", () => {
  const hit: SearchHit = { kind: "folder", id: "f1", label: "Biopsies", project };
  assert.equal(hitHref(hit), "/projects/p1?tab=slides&folder=f1");
});

test("the search scopes and groups say folders and keep no case wording", () => {
  assert.ok(searchScopes.some((scope) => scope.value === "folders" && scope.label === "Folders"));
  assert.ok(hitGroups.some((group) => group.kinds.includes("folder" as never)));
  assert.ok(!searchScopes.some((scope) => /case/iu.test(scope.value)));
});
