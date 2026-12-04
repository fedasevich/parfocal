import assert from "node:assert/strict";
import { test } from "node:test";
import {
  decodeHints,
  encodeHints,
  type FileIdentity,
  interruptedEntry,
  retryDelaysMs,
  sameFile,
  startedEntry,
  uploadMetaOf,
  withDone,
  withError,
  withManualRetry,
  withPause,
  withProgress,
} from "../src/upload/entries.ts";

const identity: FileIdentity = {
  projectId: "p1",
  folderId: "f1",
  name: "slide-1g.bin",
  size: 1_073_741_824,
  lastModified: 1_700_000_000_000,
};

test("a file is the same file when project, name, size and modified time match", () => {
  assert.ok(sameFile(identity, { ...identity, folderId: null }));
  assert.ok(!sameFile(identity, { ...identity, lastModified: 1 }));
  assert.ok(!sameFile(identity, { ...identity, projectId: "p2" }));
});

test("errors retry on the back-off schedule and then wait for the person", () => {
  let entry = startedEntry("f1", identity);
  for (const [index, delay] of retryDelaysMs.entries()) {
    entry = withError(entry, 1_000);
    assert.equal(entry.status, "retrying");
    assert.equal(entry.attempt, index + 1);
    assert.equal(entry.retryAt, 1_000 + delay);
  }
  entry = withError(entry, 1_000);
  assert.equal(entry.status, "failed");
  assert.equal(entry.retryAt, null);
  assert.equal(withManualRetry(entry).attempt, 0);
  assert.equal(withManualRetry(entry).status, "uploading");
});

test("progress resets the attempts, and a paused file stays paused", () => {
  let entry = withError(startedEntry("f1", identity), 0);
  entry = withProgress(entry, 100);
  assert.equal(entry.status, "uploading");
  assert.equal(entry.attempt, 0);
  assert.equal(withProgress(withPause(entry, true), 200).status, "paused");
  assert.equal(withPause(withPause(entry, true), false).status, "uploading");
});

test("a finished file stays finished and counts every byte", () => {
  const done = withDone(startedEntry("f1", identity), identity.size);
  assert.equal(done.bytesUploaded, identity.size);
  assert.equal(withProgress(done, 5), done);
  assert.equal(withPause(done, true), done);
});

test("only unfinished files are kept as hints for a reload", () => {
  const unfinished = startedEntry("f1", identity);
  const finished = withDone(startedEntry("f2", { ...identity, name: "other.bin" }), 1);
  const hints = decodeHints(encodeHints([unfinished, finished]));
  assert.deepEqual(hints, [identity]);
  assert.equal(interruptedEntry(hints[0] as FileIdentity).status, "interrupted");
});

test("broken hints are ignored", () => {
  assert.deepEqual(decodeHints(null), []);
  assert.deepEqual(decodeHints("{"), []);
  assert.deepEqual(decodeHints('[{"name":1}]'), []);
});

test("hints stored with a case ID are dropped and older project level hints are kept", () => {
  const stored = JSON.stringify([
    { projectId: "p1", caseId: "c1", name: "a.svs", size: 1, lastModified: 2 },
    { projectId: "p1", caseId: null, name: "b.svs", size: 1, lastModified: 2 },
    { projectId: "p1", folderId: "f1", name: "c.svs", size: 1, lastModified: 2 },
  ]);
  assert.deepEqual(
    decodeHints(stored).map((hint) => [hint.name, hint.folderId]),
    [
      ["b.svs", null],
      ["c.svs", "f1"],
    ],
  );
});

test("a result file is sent as a result with or without its slide", () => {
  assert.equal(uploadMetaOf(identity).kind, undefined);
  assert.deepEqual(uploadMetaOf({ ...identity, result: true }), {
    project_id: "p1",
    folder_id: "f1",
    kind: "result",
    size: 1_073_741_824,
    last_modified: 1_700_000_000_000,
  });
  assert.equal(uploadMetaOf({ ...identity, slideId: "s1" }).slide_id, "s1");
  assert.equal(uploadMetaOf({ ...identity, slideId: "s1" }).kind, "result");
});
