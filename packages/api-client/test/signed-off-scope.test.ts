import assert from "node:assert/strict";
import { after, afterEach, before, test } from "node:test";
import { setupServer } from "msw/node";
import { defaultFakeView, fakeApiHandlers, scenario, setFakeView } from "../src/fake/index.ts";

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

const patch = async (id: string, body: unknown) => {
  const response = await fetch(`/api/review-tasks/${id}`, {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const text = await response.text();
  const code = text ? (JSON.parse(text) as { code?: string }).code : undefined;
  return { status: response.status, code };
};

test("a signed-off task refuses a new scope with scope-signed-off", async () => {
  const signed = scenario.reviewTasks.find((task) => task.status === "signed");
  assert.ok(signed);
  assert.deepEqual(await patch(signed.id, { scope: { kind: "unsure-zones" } }), {
    status: 409,
    code: "scope-signed-off",
  });
  assert.deepEqual(await patch(signed.id, { extra_scopes: [{ kind: "inside-rois" }] }), {
    status: 409,
    code: "scope-signed-off",
  });
});
