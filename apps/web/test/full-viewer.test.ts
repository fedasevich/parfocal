import assert from "node:assert/strict";
import { test } from "node:test";
import { fakeViewerIssueFor, fakeViewerSceneFor } from "../src/fake-api/viewer-scene-rules.ts";
import { mockScenes } from "../src/screens/scenes.ts";
import { presetProblem } from "../src/screens/viewer/preset-name.ts";
import {
  isOldViewerScene,
  placeOfGuidedScene,
  placeOfViewerScene,
} from "../src/viewer/old-scenes.ts";

test("every scene of the first full viewer is known as an old address", () => {
  const old = [...mockScenes.viewer, ...mockScenes.layers, ...mockScenes.navigator];
  for (const scene of old) assert.ok(isOldViewerScene(scene), scene);
  assert.ok(!isOldViewerScene("streaming"));
  assert.ok(!isOldViewerScene("toString"));
  assert.ok(!isOldViewerScene(undefined));
});

test("an old scene opens the place of the live viewer that shows the same", () => {
  assert.deepEqual(placeOfViewerScene("objects"), {});
  assert.deepEqual(placeOfViewerScene("heat"), { tab: "display" });
  assert.deepEqual(placeOfViewerScene("grid"), { mode: "cells" });
  assert.deepEqual(placeOfViewerScene("withdrawn"), { issue: "withdrawn" });
  assert.deepEqual(placeOfGuidedScene("region"), { mode: "guided", object: "T5" });
  assert.deepEqual(placeOfGuidedScene("comments"), {
    mode: "guided",
    object: "T2",
    tab: "comments",
  });
  assert.deepEqual(placeOfGuidedScene("cellrest"), { mode: "cells" });
  assert.deepEqual(placeOfGuidedScene("nonsense"), { mode: "guided" });
});

test("only the streaming scene of the slide route streams the AI", () => {
  assert.equal(fakeViewerSceneFor("/projects/p/slides/s", {}), "ready");
  assert.equal(fakeViewerSceneFor("/projects/p/slides/s", { scene: "streaming" }), "streaming");
  assert.equal(fakeViewerSceneFor("/projects/p/slides/s", { run: "streaming" }), "streaming");
  assert.equal(
    fakeViewerSceneFor("/projects/p/slides/s/live", { scene: "streaming" }),
    "streaming",
  );
  assert.equal(fakeViewerSceneFor("/projects/p/slides/s/live", {}), null);
  assert.equal(fakeViewerSceneFor("/my-work", {}), null);
});

test("a fake issue stays until a link names another or an index page opens", () => {
  assert.equal(fakeViewerIssueFor("/projects/p/slides/s", { issue: "withdrawn" }), "withdrawn");
  assert.equal(fakeViewerIssueFor("/projects/p/slides/s", {}), undefined);
  assert.equal(fakeViewerIssueFor("/my-work", {}), undefined);
  for (const path of ["/prototype", "/issue-states", "/flow-map", "/flow-map/walkthrough/5"])
    assert.equal(fakeViewerIssueFor(path, {}), null, path);
});

test("a preset needs a name that is not taken", () => {
  assert.equal(presetProblem("  ", []), "Name the preset.");
  assert.equal(presetProblem("task default", []), "You already have a preset called Task default.");
  assert.equal(
    presetProblem("dots, no ids", ["Dots, no IDs"]),
    "You already have a preset called Dots, no IDs.",
  );
  assert.equal(presetProblem("Fill by score", ["Dots, no IDs"]), null);
});
