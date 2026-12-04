import assert from "node:assert/strict";
import { after, afterEach, before, test } from "node:test";
import { setupServer } from "msw/node";
import {
  defaultFakeView,
  fakeApiHandlers,
  scenario,
  scenarioCaseOverlays,
  setFakeView,
} from "../src/fake/index.ts";
import { getFolder, getSharedReport } from "../src/index.ts";

const server = setupServer(...fakeApiHandlers("all"));
let patchedFetch: typeof fetch;

before(() => {
  server.listen({ onUnhandledFrame: "error" });
  patchedFetch = globalThis.fetch;
  globalThis.fetch = (input, init) =>
    patchedFetch(new URL(input instanceof Request ? input.url : input, "http://app.test"), init);
});

afterEach(() => {
  setFakeView(defaultFakeView);
});

after(() => {
  server.close();
  globalThis.fetch = patchedFetch;
});

const showcase = scenario.folders.find(
  (item) => item.label === "Showcase case" && item.project === "P03",
);

test("the showcase case opens with its three gallery slides", async () => {
  assert.ok(showcase);
  const opened = await getFolder(scenario.projectByCode(showcase.project).id, showcase.id);
  assert.equal(opened.status, 200);
  if (opened.status !== 200) return;
  assert.equal(opened.data.name, "Showcase case");
  assert.deepEqual(
    opened.data.slides.map((slide) => slide.label),
    ["CMU-1-Small-Region.svs", "CMU-1.ndpi", "Philips-4.tiff"],
  );
});

test("the showcase shared report link opens", async () => {
  const shared = await getSharedReport(scenarioCaseOverlays.showcaseReportToken);
  assert.equal(shared.status, 200);
  if (shared.status !== 200) return;
  assert.ok(shared.data.task_name.length > 0);
});
