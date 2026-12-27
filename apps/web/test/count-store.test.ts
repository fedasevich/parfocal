import assert from "node:assert/strict";
import { test } from "node:test";
import type { CountEditItem } from "../src/viewer/count/count-model.ts";
import {
  type CountBase,
  CountStore,
  type CountTransport,
  type SaveProblem,
} from "../src/viewer/count/count-store.ts";
import { rulesOf, withCutoff } from "../src/viewer/stain/stain-rules.ts";

const base: CountBase = {
  revision: 3,
  rules: rulesOf({}),
  marks: new Map([[1, "negative"]]),
  edits: [],
};

const settle = () => new Promise((resolve) => setTimeout(resolve, 5));

function setUp(transport: Partial<CountTransport> = {}, problem: SaveProblem = "failed") {
  const sent: string[] = [];
  const problems: SaveProblem[] = [];
  const store = new CountStore(base, {
    transport: {
      saveRules: (revision, rules) => {
        sent.push(`rules ${revision} ${rules.cutoffs[0]}`);
        return Promise.resolve({ revision: revision + 1 });
      },
      saveMarks: (marks) => {
        sent.push(`marks ${marks.map(({ cell, mark }) => `${cell}:${mark}`).join()}`);
        return Promise.resolve({});
      },
      addEdit: (draft) => {
        sent.push(`add ${draft.kind}`);
        return Promise.resolve({
          ...draft,
          id: `id-${sent.length}`,
          darkness: 0.4,
          inside: true,
          by: "me",
          at: null,
        });
      },
      changeEdit: (id, state) => {
        sent.push(`change ${id} ${state}`);
        return Promise.resolve();
      },
      removeEdit: (id) => {
        sent.push(`remove ${id}`);
        return Promise.resolve();
      },
      ...transport,
    },
    problemOf: () => problem,
    onProblem: (found) => problems.push(found),
  });
  return { store, sent, problems };
}

const drawn = (key: string): CountEditItem => ({
  key,
  kind: "add",
  outline: [0, 0, 5, 0, 5, 5],
  hides: [],
  state: "positive",
  darkness: null,
  inside: true,
  by: null,
  at: null,
});

test("a mark shows at once, is saved after it and can be undone", async () => {
  const { store, sent } = setUp();
  store.apply({
    marks: [
      { cell: 1, mark: "positive" },
      { cell: 2, mark: "positive" },
    ],
  });
  assert.equal(store.read().marks.get(1), "positive");
  assert.ok(store.read().saving);
  await settle();
  assert.ok(!store.read().saving);
  store.undo();
  assert.equal(store.read().marks.get(1), "negative");
  assert.equal(store.read().marks.has(2), false);
  await settle();
  assert.deepEqual(sent, ["marks 1:positive,2:positive", "marks 1:negative,2:null"]);
  assert.equal(store.undo(), null);
});

test("a failed save goes back, is told and leaves later changes alone", async () => {
  let calls = 0;
  const { store, problems } = setUp({
    saveMarks: () => {
      calls += 1;
      return calls === 1 ? Promise.reject(new Error("offline")) : Promise.resolve({});
    },
  });
  store.apply({ marks: [{ cell: 1, mark: "positive" }] });
  store.apply({ marks: [{ cell: 7, mark: "undefined" }] });
  await settle();
  assert.deepEqual(problems, ["failed"]);
  assert.equal(store.read().marks.get(1), "negative");
  assert.equal(store.read().marks.get(7), "undefined");
  assert.equal(store.read().undoable, 1);
});

test("quick moves of the cutoff are saved as one and carry the newest revision", async () => {
  const { store, sent } = setUp();
  for (const cutoff of [0.21, 0.22, 0.23, 0.24])
    store.apply({ rules: withCutoff(base.rules, cutoff) });
  assert.deepEqual(store.read().rules.cutoffs, [0.24]);
  await settle();
  store.apply({ rules: withCutoff(base.rules, 0.3) });
  await settle();
  assert.deepEqual(sent, ["rules 3 0.21", "rules 4 0.24", "rules 5 0.3"]);
  store.undo();
  assert.deepEqual(store.read().rules.cutoffs, [0.24]);
});

test("a stale cutoff drops every waiting cutoff but keeps the marks", async () => {
  const { store, problems } = setUp(
    {
      saveRules: () => Promise.reject(new Error("stale")),
    },
    "stale",
  );
  store.apply({ rules: withCutoff(base.rules, 0.3) });
  store.apply({ rules: withCutoff(base.rules, 0.4) });
  store.apply({ marks: [{ cell: 5, mark: "positive" }] });
  await settle();
  assert.deepEqual(problems, ["stale"]);
  assert.deepEqual(store.read().rules.cutoffs, [0.2]);
  assert.equal(store.read().marks.get(5), "positive");
});

test("an added cell gets its darkness from the server and undo removes it there", async () => {
  const { store, sent } = setUp();
  store.apply({ add: [drawn("new-1")] });
  assert.equal(store.read().edits.length, 1);
  await settle();
  assert.equal(store.read().edits[0]?.darkness, 0.4);
  store.setBase({ ...base, edits: [{ ...drawn("id-1"), darkness: 0.4 }] });
  assert.equal(store.read().edits[0]?.key, "new-1");
  store.undo();
  assert.equal(store.read().edits.length, 0);
  await settle();
  assert.deepEqual(sent, ["add add", "remove id-1"]);
});

test("undoing a merge of an added cell brings the added cell back", async () => {
  const { store, sent } = setUp();
  store.apply({ add: [drawn("new-1")] });
  await settle();
  store.apply({ drop: ["new-1"], add: [{ ...drawn("new-2"), kind: "merge", hides: [4] }] });
  await settle();
  store.undo();
  await settle();
  assert.deepEqual(
    store.read().edits.map((edit) => edit.key),
    ["new-1"],
  );
  assert.deepEqual(sent, ["add add", "remove id-1", "add merge", "remove id-3", "add add"]);
});

test("a locked count drops everything that waits", async () => {
  const { store, problems } = setUp(
    {
      saveMarks: () => Promise.reject(new Error("locked")),
    },
    "locked",
  );
  store.apply({ marks: [{ cell: 5, mark: "positive" }] });
  store.apply({ marks: [{ cell: 6, mark: "positive" }] });
  await settle();
  assert.deepEqual(problems, ["locked"]);
  assert.equal(store.read().marks.size, 1);
  assert.equal(store.undo(), null);
});

test("an added cell changes its state in place and goes back", async () => {
  const { store, sent } = setUp();
  store.apply({ add: [drawn("new-1")] });
  store.apply({ restate: [{ key: "new-1", state: "negative" }] });
  assert.equal(store.read().edits[0]?.state, "negative");
  store.undo();
  await settle();
  assert.equal(store.read().edits[0]?.state, "positive");
  assert.deepEqual(sent, ["add add", "change id-1 negative", "change id-1 positive"]);
});
