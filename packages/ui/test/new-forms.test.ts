import assert from "node:assert/strict";
import { test } from "node:test";
import { caseProblem, defaultTaxonomyFor, projectProblem } from "../src/lib/new-forms.ts";

test("a project needs a name", () => {
  const base = { name: "", privacy: "clinical", template: "none", taxonomy: "pannuke" } as const;
  assert.equal(projectProblem(base), "Give the project a name.");
  assert.equal(projectProblem({ ...base, name: "  " }), "Give the project a name.");
  assert.equal(projectProblem({ ...base, name: "Fake study" }), null);
});

test("the cell review template starts with the PanNuke classes and the others with sentinel node", () => {
  assert.equal(defaultTaxonomyFor("cell-review"), "pannuke");
  assert.equal(defaultTaxonomyFor("sentinel-node"), "sentinel-node");
  assert.equal(defaultTaxonomyFor("none"), "sentinel-node");
});

test("a case needs an ID", () => {
  assert.equal(caseProblem(""), "Give the case an ID.");
  assert.equal(caseProblem("  "), "Give the case an ID.");
  assert.equal(caseProblem("S26-1"), null);
});
