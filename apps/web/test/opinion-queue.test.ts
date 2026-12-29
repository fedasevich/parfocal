import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { ApiError, type getOpinionResponse, type Opinion } from "@parfocal/api-client";
import { QueryClient } from "@tanstack/react-query";
import { createOpinionQueue } from "../src/screens/review/opinion-queue.ts";

const queryKey = ["/api/review-tasks/t/slides/s/opinion"] as const;

const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 5));

const opinion = (answers: Record<string, unknown>, version: string): Opinion => ({
  reviewer_id: "me",
  form_version: 1,
  questions: [],
  answers,
  version,
  draft: true,
  read: "single",
  updated_at: null,
});

type Call = {
  readonly answers: Record<string, unknown>;
  readonly version: string | null;
  readonly resolve: (saved: Opinion) => void;
  readonly reject: (error: unknown) => void;
};

const changedElsewhere = () =>
  new ApiError("conflict", 409, {
    type: "about:blank",
    title: "The opinion changed",
    status: 409,
    code: "opinion-changed",
  });

function harness() {
  const queryClient = new QueryClient();
  queryClient.setQueryData(queryKey, {
    status: 200,
    data: opinion({}, "0"),
    headers: new Headers(),
  });
  const calls: Call[] = [];
  const page = new EventTarget();
  let reloaded = 0;
  const queue = createOpinionQueue({
    queryClient,
    queryKey,
    page,
    onReloaded: () => {
      reloaded += 1;
    },
    send: (answers, version) =>
      new Promise<Opinion>((resolve, reject) => {
        calls.push({ answers, version, resolve, reject });
      }),
  });
  const call = (at: number) => {
    const found = calls[at];
    assert.ok(found, `no call ${at}`);
    return found;
  };
  const warns = () => {
    const event = new Event("beforeunload", { cancelable: true });
    page.dispatchEvent(event);
    return event.defaultPrevented;
  };
  const cached = () => {
    const data = queryClient.getQueryData<getOpinionResponse>(queryKey);
    return data?.status === 200 ? data.data.answers : undefined;
  };
  return { queue, calls, call, page, warns, cached, reloaded: () => reloaded };
}

describe("the opinion queue", () => {
  test("keeps a failed answer, says so, warns on leaving and sends it again", async () => {
    const h = harness();
    h.queue.save("grade", 4, "4");
    assert.equal(h.warns(), true);
    h.call(0).reject(new TypeError("offline"));
    await settle();
    assert.equal(h.queue.status().failed, true);
    assert.equal(h.queue.status().saving, false);
    assert.deepEqual(h.queue.status().edits, { grade: "4" });
    assert.equal(h.warns(), true);

    h.queue.retry();
    assert.equal(h.queue.status().failed, true);
    assert.deepEqual(h.call(1).answers, { grade: 4 });
    h.call(1).resolve(opinion({ grade: 4 }, "1"));
    await settle();
    assert.equal(h.queue.status().failed, false);
    assert.equal(h.warns(), false);
    assert.deepEqual(h.queue.status().edits, {});
    assert.deepEqual(h.cached(), { grade: 4 });
  });

  test("sends failed answers again when the connection returns", async () => {
    const h = harness();
    h.queue.save("grade", 4, "4");
    h.call(0).reject(new TypeError("offline"));
    await settle();
    h.page.dispatchEvent(new Event("online"));
    assert.deepEqual(h.call(1).answers, { grade: 4 });
  });

  test("a flush tries the failed answers once more and reports what is left", async () => {
    const h = harness();
    h.queue.save("grade", 4, "4");
    h.call(0).reject(new TypeError("offline"));
    await settle();
    const flushed = h.queue.flush();
    h.call(1).reject(new TypeError("offline"));
    assert.equal(await flushed, false);
  });

  test("sends one request at a time and keeps the newest value", async () => {
    const h = harness();
    h.queue.save("note", "a", "a");
    h.queue.save("note", "ab", "ab");
    h.queue.save("grade", 2, "2");
    const flushed = h.queue.flush();
    assert.equal(h.calls.length, 1);
    h.call(0).resolve(opinion({ note: "a" }, "1"));
    await settle();
    assert.deepEqual(h.cached(), { note: "ab", grade: 2 });
    assert.deepEqual(h.queue.status().edits, { note: "ab", grade: "2" });
    assert.deepEqual(h.call(1).answers, { note: "ab", grade: 2 });
    assert.equal(h.call(1).version, "1");
    h.call(1).resolve(opinion({ note: "ab", grade: 2 }, "2"));
    assert.equal(await flushed, true);
  });

  test("a failed answer stays failed when a later one saves", async () => {
    const h = harness();
    h.queue.save("grade", 4, "4");
    h.queue.save("note", "a", "a");
    h.call(0).reject(new TypeError("offline"));
    await settle();
    h.call(1).resolve(opinion({ note: "a" }, "1"));
    await settle();
    assert.equal(h.queue.status().failed, true);
    assert.deepEqual(h.queue.status().edits, { grade: "4" });
  });

  test("keeps the edit of a save that started right after the last one finished", async () => {
    const h = harness();
    h.queue.save("note", "a", "a");
    const flushed = h.queue.flush();
    h.call(0).resolve(opinion({ note: "a" }, "1"));
    await flushed;
    h.queue.save("note", "ab", "ab");
    await settle();
    assert.deepEqual(h.queue.status().edits, { note: "ab" });
  });

  test("after a change elsewhere drops every edit, shows the server answers and fails the flush", async () => {
    const h = harness();
    let told = 0;
    h.queue.subscribe(() => {
      told += 1;
    });
    h.queue.save("grade", 5, "5");
    const flushed = h.queue.flush();
    h.call(0).reject(changedElsewhere());
    assert.equal(await flushed, false);
    assert.deepEqual(h.queue.status().edits, {});
    assert.deepEqual(h.cached(), {});
    assert.equal(h.queue.status().reloads, 1);
    assert.equal(h.reloaded(), 1);
    assert.equal(h.queue.status().failed, false);
    assert.ok(told > 0);
  });
});
