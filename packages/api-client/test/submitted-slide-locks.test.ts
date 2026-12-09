import assert from "node:assert/strict";
import { after, afterEach, before, test } from "node:test";
import { setupServer } from "msw/node";
import { defaultFakeView, fakeApiHandlers, scenario, setFakeView } from "../src/fake/index.ts";
import { rt17 } from "../src/fake/scenario-review.ts";
import { taskSlides } from "../src/fake/scenario-task.ts";

const server = setupServer(...fakeApiHandlers("all"));
let patchedFetch: typeof fetch;

before(() => {
  server.listen({ onUnhandledFrame: "error" });
  patchedFetch = globalThis.fetch;
  globalThis.fetch = (input, init) =>
    patchedFetch(new URL(input instanceof Request ? input.url : input, "http://app.test"), init);
});

afterEach(() => setFakeView(defaultFakeView));

after(() => {
  server.close();
  globalThis.fetch = patchedFetch;
});

const taskId = scenario.reviewTasks.find((task) => task.id !== rt17.id)?.id;
const slideId = taskSlides[0]?.id;
assert.ok(taskId && slideId);
const base = `/api/review-tasks/${taskId}/slides/${slideId}`;

const send = async (method: string, path: string, body: unknown = {}) => {
  const response = await fetch(`${base}${path}`, {
    method,
    headers: { "content-type": "application/json" },
    ...(method === "DELETE" ? {} : { body: JSON.stringify(body) }),
  });
  const text = await response.text();
  const code = text ? (JSON.parse(text) as { code?: string }).code : undefined;
  return { status: response.status, code };
};

const writes = () => [
  send("PUT", "/decisions/T1", { value: "agree" }),
  send("DELETE", "/decisions/T1"),
  send("POST", "/decisions/batch", { decisions: [{ object: "T2", value: "agree" }] }),
  send("POST", "/decisions/batch-clear", { objects: ["T2"] }),
  send("PUT", "/skips/T1", {}),
  send("DELETE", "/skips/T1"),
];

test("a submitted slide refuses every decision write until it is reopened", async () => {
  for (const before of await Promise.all(writes()))
    assert.notEqual(before.code, "already-submitted");
  const submitted = await send("POST", "/submit");
  assert.equal(submitted.status, 200);
  for (const refused of await Promise.all(writes())) {
    assert.deepEqual(refused, { status: 409, code: "already-submitted" });
  }
  assert.equal((await send("POST", "/reopen")).status, 200);
  for (const reopened of await Promise.all(writes())) {
    assert.notEqual(reopened.code, "already-submitted");
  }
});
