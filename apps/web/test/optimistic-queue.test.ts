import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { QueryClient } from "@tanstack/react-query";
import {
  createOptimisticQueue,
  type OptimisticWrite,
} from "../src/screens/disagreements/optimistic-queue.ts";

type Data = { readonly marks: readonly string[] };

const key = ["/api/review-tasks/t/disagreement-queue"] as const;

const settle = () => new Promise<void>((resolve) => setImmediate(resolve));

const marks = (client: QueryClient) =>
  client.getQueryData<{ status: number; data: Data }>(key)?.data.marks ?? [];

function setup() {
  const client = new QueryClient();
  client.setQueryData(key, { status: 200, data: { marks: [] } });
  const queue = createOptimisticQueue<Data>(client, key);
  const calls: { resolve: (status: number) => void; reject: () => void }[] = [];
  const write = (mark: string): OptimisticWrite<Data> => ({
    patch: (data) => ({ marks: [...data.marks, mark] }),
    send: () =>
      new Promise((resolve, reject) => {
        calls.push({
          resolve: (status) => resolve({ status }),
          reject: () => reject(new Error("x")),
        });
      }),
  });
  return { client, queue, calls, write };
}

describe("the optimistic queue", () => {
  test("shows a write in the cache before the server answers and sends in order", async () => {
    const { client, queue, calls, write } = setup();
    const first = queue.push(write("a"));
    const second = queue.push(write("b"));
    assert.deepEqual(marks(client), ["a", "b"]);
    assert.equal(calls.length, 1);
    assert.deepEqual(queue.status(), { waiting: 2, failed: 0 });
    calls[0]?.resolve(200);
    assert.equal(await first, true);
    await settle();
    assert.equal(calls.length, 2);
    calls[1]?.resolve(200);
    assert.equal(await second, true);
    assert.deepEqual(queue.status(), { waiting: 0, failed: 0 });
  });

  test("rolls back a refused write, keeps the others and retries it", async () => {
    const { client, queue, calls, write } = setup();
    const first = queue.push(write("a"));
    const second = queue.push(write("b"));
    calls[0]?.reject();
    assert.equal(await first, false);
    assert.deepEqual(marks(client), ["b"]);
    assert.deepEqual(queue.status(), { waiting: 1, failed: 1 });
    await settle();
    calls[1]?.resolve(200);
    assert.equal(await second, true);
    assert.deepEqual(marks(client), ["b"]);
    assert.deepEqual(queue.status(), { waiting: 0, failed: 1 });

    queue.retry();
    assert.deepEqual(marks(client), ["b", "a"]);
    await settle();
    calls[2]?.resolve(200);
    await settle();
    assert.deepEqual(queue.status(), { waiting: 0, failed: 0 });
  });

  test("a saved write makes the reads that count it stale", async () => {
    const client = new QueryClient();
    const summary = ["/api/review-tasks/t/sign-off-summary"] as const;
    client.setQueryData(key, { status: 200, data: { marks: [] } });
    client.setQueryData(summary, { status: 200, data: { open: 1 } });
    const queue = createOptimisticQueue<Data>(client, key, [summary]);
    const saved = queue.push({
      patch: (data) => data,
      send: () => Promise.resolve({ status: 200 }),
    });
    assert.equal(client.getQueryState(summary)?.isInvalidated, false);
    assert.equal(await saved, true);
    await settle();
    assert.equal(client.getQueryState(summary)?.isInvalidated, true);
  });

  test("treats a problem answer as a refusal and discard forgets it", async () => {
    const { client, queue, calls, write } = setup();
    const pushed = queue.push(write("a"));
    calls[0]?.resolve(500);
    assert.equal(await pushed, false);
    assert.deepEqual(marks(client), []);
    queue.discard();
    assert.deepEqual(queue.status(), { waiting: 0, failed: 0 });
  });
});
