import assert from "node:assert/strict";
import { test } from "node:test";
import { createUploader } from "../src/study/study-upload.ts";

const memory = () => {
  const items = new Map<string, string>();
  return {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, value),
    removeItem: (key: string) => void items.delete(key),
  };
};

test("sends the later parts when one part is refused, and keeps the refused one waiting", async () => {
  const sent: number[] = [];
  const uploader = createUploader({
    transport: {
      session: () => Promise.resolve(),
      part: (_key, seq) => {
        if (seq === 0) return Promise.reject(new Error("refused"));
        sent.push(seq);
        return Promise.resolve();
      },
    },
    readSession: () => undefined,
    readBatch: (sessionId, index) => Promise.resolve({ sessionId, index, events: [] }),
    storage: memory(),
  });
  uploader.queuePart("s-1", 0);
  uploader.queuePart("s-1", 1);

  await uploader.flush();

  assert.deepEqual(sent, [1]);
  assert.equal(uploader.pending(), 1);
  assert.equal(uploader.state(), "waiting");
});
