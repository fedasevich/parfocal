import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { getMyHome, type Home } from "@parfocal/api-client";
import { fakeApiHandlers } from "@parfocal/api-client/fake";
import { setupServer } from "msw/node";
import { scenarioIdsFrom } from "../src/flow-map/scenario-ids.ts";

const server = setupServer(...fakeApiHandlers("all"));
let patchedFetch: typeof fetch;

before(() => {
  server.listen({ onUnhandledFrame: "error" });
  patchedFetch = globalThis.fetch;
  globalThis.fetch = (input, init) =>
    patchedFetch(new URL(input instanceof Request ? input.url : input, "http://app.test"), init);
});

after(() => {
  globalThis.fetch = patchedFetch;
  server.close();
});

async function fakeHome(): Promise<Home> {
  const response = await getMyHome();
  assert.equal(response.status, 200);
  return response.data;
}

test("the scenario ids come from the fake home resume", async () => {
  const home = await fakeHome();
  assert.ok(home.resume);
  assert.deepEqual(scenarioIdsFrom(home), {
    researchProject: home.resume.project.id,
    task: home.resume.task_id,
    slide: home.resume.slide_id,
  });
});

test("without a resume the scenario ids come from the first task with a slide left", async () => {
  const home = { ...(await fakeHome()), resume: null };
  const task = home.tasks.find((candidate) => candidate.next_slide_id !== null);
  assert.ok(task?.next_slide_id);
  assert.deepEqual(scenarioIdsFrom(home), {
    researchProject: task.project.id,
    task: task.id,
    slide: task.next_slide_id,
  });
});

test("no home and no work give no scenario ids", async () => {
  assert.equal(scenarioIdsFrom(undefined), undefined);
  const home = await fakeHome();
  assert.equal(scenarioIdsFrom({ ...home, resume: null, tasks: [] }), undefined);
});
