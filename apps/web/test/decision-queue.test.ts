import assert from "node:assert/strict";
import { describe, test } from "node:test";
import type { listDecisionsResponse, ReviewDecision } from "@parfocal/api-client";
import { QueryClient } from "@tanstack/react-query";
import { agreeWithTheAi, countOf } from "../src/screens/review/decision-mapping.ts";
import {
  createDecisionQueue,
  type DecisionSender,
  shownDecision,
  withDecision,
} from "../src/screens/review/decision-queue.ts";

const key = ["/api/review-tasks/t/slides/s/decisions"] as const;

const settle = () => new Promise<void>((resolve) => setImmediate(resolve));

const decision = (object: string, value: ReviewDecision["value"]): ReviewDecision =>
  shownDecision(
    object,
    { kind: object.startsWith("C") ? "cell" : "region", number: Number(object.slice(1)) },
    undefined,
    agreeWithTheAi,
    value ?? "",
    countOf({ value }),
    { value },
  );

type Call = {
  readonly kind: "save" | "clear";
  readonly object: string;
  readonly resolve: () => void;
  readonly reject: () => void;
};

function manualSender() {
  const calls: Call[] = [];
  const sender: DecisionSender = {
    save: (object, draft) =>
      new Promise<ReviewDecision>((resolve, reject) => {
        calls.push({
          kind: "save",
          object,
          resolve: () => resolve(decision(object, draft.value ?? "agree")),
          reject: () => reject(new Error("refused")),
        });
      }),
    clear: (object) =>
      new Promise<void>((resolve, reject) => {
        calls.push({
          kind: "clear",
          object,
          resolve: () => resolve(),
          reject: () => reject(new Error("refused")),
        });
      }),
  };
  return { calls, sender };
}

function cached(client: QueryClient): Record<string, string> {
  const data = client.getQueryData<listDecisionsResponse>(key);
  if (data?.status !== 200) return {};
  return Object.fromEntries(data.data.map((item) => [item.object, item.value ?? ""]));
}

function clientWith(decisions: ReviewDecision[]) {
  const client = new QueryClient();
  client.setQueryData<listDecisionsResponse>(key, {
    status: 200,
    data: decisions,
    headers: new Headers(),
  });
  return client;
}

const press = (object: string, value: ReviewDecision["value"]) => ({
  kind: "save" as const,
  object,
  draft: { value },
  shown: decision(object, value),
});

describe("decision queue", () => {
  test("a press shows in the cache before the server answers", async () => {
    const client = clientWith([decision("T1", "agree")]);
    const { calls, sender } = manualSender();
    const queue = createDecisionQueue(client, key, sender);
    const saved = queue.push(press("T2", "disagree"));
    assert.deepEqual(cached(client), { T1: "agree", T2: "disagree" });
    assert.equal(queue.status().phase, "saving");
    assert.equal(queue.status().waiting, 1);
    calls[0]?.resolve();
    assert.equal(await saved, true);
    assert.deepEqual(cached(client), { T1: "agree", T2: "disagree" });
    assert.deepEqual(queue.status(), { phase: "saved", waiting: 0, failed: 0 });
  });

  test("a failed save rolls the object back in the cache and keeps a retry", async () => {
    const client = clientWith([decision("T1", "agree")]);
    const { calls, sender } = manualSender();
    const queue = createDecisionQueue(client, key, sender);
    const lost: string[] = [];
    queue.onFailed((object) => lost.push(object));
    const changed = queue.push(press("T1", "disagree"));
    const added = queue.push(press("T2", "unsure"));
    assert.deepEqual(cached(client), { T1: "disagree", T2: "unsure" });
    calls[0]?.reject();
    assert.equal(await changed, false);
    assert.deepEqual(cached(client), { T1: "agree", T2: "unsure" });
    assert.deepEqual(lost, ["T1"]);
    await settle();
    calls[1]?.reject();
    assert.equal(await added, false);
    assert.deepEqual(cached(client), { T1: "agree" });
    assert.deepEqual(queue.status(), { phase: "failed", waiting: 0, failed: 2 });

    queue.retry();
    assert.deepEqual(cached(client), { T1: "disagree", T2: "unsure" });
    assert.deepEqual(
      calls.slice(2).map((call) => call.object),
      ["T1"],
    );
    calls[2]?.resolve();
    await settle();
    calls[3]?.resolve();
    await settle();
    assert.deepEqual(cached(client), { T1: "disagree", T2: "unsure" });
    assert.deepEqual(queue.status(), { phase: "saved", waiting: 0, failed: 0 });
  });

  test("saves go out one at a time in the order of the presses", async () => {
    const client = clientWith([]);
    const { calls, sender } = manualSender();
    const queue = createDecisionQueue(client, key, sender);
    void queue.push(press("T1", "agree"));
    void queue.push(press("T2", "disagree"));
    void queue.push(press("T3", "unsure"));
    assert.equal(calls.length, 1);
    calls[0]?.reject();
    await settle();
    assert.equal(calls.length, 2);
    calls[1]?.resolve();
    await settle();
    calls[2]?.resolve();
    await settle();
    assert.deepEqual(
      calls.map((call) => call.object),
      ["T1", "T2", "T3"],
    );
    assert.deepEqual(cached(client), { T2: "disagree", T3: "unsure" });
  });

  test("undo of an unsaved press clears it after the press is sent", async () => {
    const client = clientWith([]);
    const { calls, sender } = manualSender();
    const queue = createDecisionQueue(client, key, sender);
    void queue.push(press("C4", "agree"));
    void queue.push({ kind: "clear", object: "C4" });
    assert.deepEqual(cached(client), {});
    calls[0]?.resolve();
    await settle();
    assert.deepEqual(cached(client), {});
    assert.equal(calls[1]?.kind, "clear");
    calls[1]?.resolve();
    await settle();
    assert.deepEqual(cached(client), {});
    assert.equal(queue.status().phase, "saved");
  });

  test("a newer press replaces a failed one, so a retry never sends the old answer", async () => {
    const client = clientWith([]);
    const { calls, sender } = manualSender();
    const queue = createDecisionQueue(client, key, sender);
    void queue.push(press("T1", "agree"));
    calls[0]?.reject();
    await settle();
    assert.equal(queue.status().failed, 1);
    void queue.push(press("T1", "unsure"));
    assert.equal(queue.status().failed, 0);
    queue.retry();
    assert.equal(calls.length, 2);
    calls[1]?.resolve();
    await settle();
    assert.deepEqual(cached(client), { T1: "unsure" });
  });

  test("a refetch that lands while saves wait keeps the pressed answers", async () => {
    const client = clientWith([]);
    const { calls, sender } = manualSender();
    const queue = createDecisionQueue(client, key, sender);
    void queue.push(press("T1", "disagree"));
    await client.query({
      queryKey: key,
      queryFn: () => ({ status: 200, data: [] as ReviewDecision[], headers: new Headers() }),
    });
    assert.deepEqual(cached(client), { T1: "disagree" });
    calls[0]?.resolve();
    await settle();
  });

  test("withDecision replaces, appends and removes one object", () => {
    const list = [decision("T1", "agree"), decision("T2", "agree")];
    assert.deepEqual(
      withDecision(list, "T1", decision("T1", "disagree")).map((item) => item.value),
      ["disagree", "agree"],
    );
    assert.equal(withDecision(list, "T3", decision("T3", "unsure")).length, 3);
    assert.deepEqual(
      withDecision(list, "T1", null).map((item) => item.object),
      ["T2"],
    );
  });

  test("whenDrained waits until every queued save finishes and retries failed saves", async () => {
    const client = clientWith([]);
    const { calls, sender } = manualSender();
    const queue = createDecisionQueue(client, key, sender);
    assert.equal(await queue.whenDrained(), true);

    void queue.push(press("T1", "agree"));
    void queue.push(press("T2", "disagree"));
    let drained: boolean | null = null;
    const waiting = queue.whenDrained().then((ok) => {
      drained = ok;
      return ok;
    });
    await settle();
    assert.equal(drained, null);
    calls[0]?.resolve();
    await settle();
    assert.equal(drained, null);
    calls[1]?.resolve();
    assert.equal(await waiting, true);

    void queue.push(press("T3", "agree"));
    await settle();
    calls[2]?.reject();
    await settle();
    assert.equal(queue.status().failed, 1);
    const retried = queue.whenDrained();
    await settle();
    assert.equal(calls[3]?.object, "T3");
    calls[3]?.resolve();
    assert.equal(await retried, true);
  });

  test("a batch save updates the cache at once and uses one batch call", async () => {
    const client = clientWith([decision("T1", "agree")]);
    const batches: string[][] = [];
    const finishes: (() => void)[] = [];
    const queue = createDecisionQueue(client, key, {
      save: () => Promise.reject(new Error("single save should not run")),
      clear: () => Promise.resolve(),
      saveBatch: (items) =>
        new Promise((resolve) => {
          batches.push(items.map((item) => item.object));
          finishes.push(() =>
            resolve(items.map((item) => decision(item.object, item.draft.value ?? "agree"))),
          );
        }),
    });
    const pushed = queue.push({
      kind: "save-batch",
      items: [
        { object: "C1", draft: { value: "agree" }, shown: decision("C1", "agree") },
        { object: "C2", draft: { value: "agree" }, shown: decision("C2", "agree") },
      ],
    });
    assert.deepEqual(cached(client), { T1: "agree", C1: "agree", C2: "agree" });
    assert.deepEqual(batches, [["C1", "C2"]]);
    const drained = queue.whenDrained();
    finishes[0]?.();
    assert.equal(await pushed, true);
    assert.equal(await drained, true);
    assert.deepEqual(cached(client), { T1: "agree", C1: "agree", C2: "agree" });
  });
});
