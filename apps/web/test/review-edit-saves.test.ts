import assert from "node:assert/strict";
import { test } from "node:test";
import type { ReviewEdit } from "@parfocal/api-client";
import type { Whole } from "../src/annotations/whole-shape.ts";
import {
  createReviewEditSaves,
  type ReviewEditServer,
  type ReviewEditState,
  versionOf,
} from "../src/viewer/review-edit-saves.ts";
import type { ReviewFix } from "../src/viewer/review-fates.ts";

const square = (size: number): Whole => ({
  type: "Polygon",
  coordinates: [
    [
      [0, 0],
      [size, 0],
      [size, size],
      [0, 0],
    ],
  ],
});

const fixOf = (size: number, classId: string | null = null): ReviewFix => ({
  classId,
  geometry: square(size),
  deleted: false,
  at: "2026-12-26T10:00:00Z",
});

class Refusal extends Error {
  readonly current: ReviewEditState | null;
  constructor(current: ReviewEditState | null) {
    super("refused");
    this.current = current;
  }
}

function fakeServer() {
  const counts = new Map<string, number>();
  const edits = new Map<string, ReviewEdit>();
  const sent: string[] = [];
  const refused: string[] = [];
  const held: string[] = [];
  let broken = false;
  let losesAnswer = false;
  const versions = () => Object.fromEntries(counts);
  const layer = () => ({ edits: [...edits.values()], versions: versions() });
  const editOf = (object: string, change: Partial<ReviewEdit>): ReviewEdit => ({
    object,
    kind: "region",
    number: 1,
    split: "",
    class_id: null,
    geometry: null,
    deleted: false,
    retired: null,
    merged_into: null,
    updated_at: "2026-12-26T10:00:00Z",
    ...change,
  });
  const check = (object: string, version: number | null | undefined) => {
    if (broken) throw new Refusal(null);
    if (versionOf(object, counts) === (version ?? 0)) return;
    const family = [...counts].filter(([name]) => name.startsWith(object));
    throw new Refusal({
      object,
      edit: edits.get(object) ?? null,
      versions: Object.fromEntries(family),
    });
  };
  const bump = (objects: readonly string[]) => {
    for (const object of objects) counts.set(object, (counts.get(object) ?? 0) + 1);
    if (losesAnswer) {
      losesAnswer = false;
      throw new Error("lost");
    }
    return { versions: Object.fromEntries(objects.map((name) => [name, counts.get(name) ?? 0])) };
  };
  const partsOf = (object: string) =>
    [...edits.keys()].filter((name) => name !== object && name.startsWith(object));
  const server: ReviewEditServer = {
    save: async (object, draft) => {
      sent.push(`save ${object} ${draft.version}`);
      await Promise.resolve();
      check(object, draft.version);
      edits.set(
        object,
        editOf(object, {
          class_id: draft.keep_class
            ? (edits.get(object)?.class_id ?? null)
            : (draft.class_id ?? null),
          geometry: (draft.geometry ?? null) as ReviewEdit["geometry"],
          deleted: draft.deleted ?? false,
        }),
      );
      return bump([object]);
    },
    clear: async (object, version, keepClass) => {
      sent.push(`clear ${object} ${version}`);
      await Promise.resolve();
      if (!edits.has(object)) return { versions: { [object]: counts.get(object) ?? 0 } };
      check(object, version);
      const classId = edits.get(object)?.class_id ?? null;
      if (keepClass && classId !== null) {
        edits.set(object, editOf(object, { class_id: classId }));
        return bump([object]);
      }
      const gone = [object, ...partsOf(object)];
      const back = [...edits.values()].filter((edit) => edit.merged_into === object);
      for (const name of [...gone, ...back.map((edit) => edit.object)]) edits.delete(name);
      return bump([...gone, ...back.map((edit) => edit.object)]);
    },
    split: async (object, parts, version) => {
      sent.push(`split ${object} ${version}`);
      await Promise.resolve();
      check(object, version);
      edits.set(object, editOf(object, { retired: "split" }));
      const made = parts.map((_, index) => `${object}${"abc"[index]}`);
      for (const name of made) edits.set(name, editOf(name, { geometry: { ...square(1) } }));
      return bump([object, ...made]);
    },
    merge: async (objects, outline, based) => {
      sent.push(`merge ${objects.join("+")} ${objects.map((name) => based[name]).join("+")}`);
      await Promise.resolve();
      for (const object of objects) check(object, based[object]);
      const [keeper = "", ...others] = objects;
      edits.set(keeper, editOf(keeper, { geometry: { ...outline } }));
      for (const name of others)
        edits.set(name, editOf(name, { retired: "merged", merged_into: keeper }));
      return bump(objects);
    },
    conflictOf: (error) => (error instanceof Refusal ? error.current : null),
    originalOf: () => [],
    refresh: () => undefined,
    refused: (object, _error, what) => refused.push(`${what} ${object}`),
    held: (object) => held.push(object),
  };
  return {
    server,
    sent,
    refused,
    held,
    layer,
    edits,
    decideClass: (object: string, classId: string | null) =>
      edits.set(object, { ...(edits.get(object) ?? editOf(object, {})), class_id: classId }),
    breakNow: (on: boolean) => {
      broken = on;
    },
    loseNextAnswer: () => {
      losesAnswer = true;
    },
  };
}

const rest = async () => {
  for (let turn = 0; turn < 60; turn += 1) await Promise.resolve();
};

function twoTabs() {
  const api = fakeServer();
  const open = () => {
    const tab = createReviewEditSaves(() => api.server);
    tab.read(api.layer());
    return tab;
  };
  return { api, here: open(), there: open() };
}

const coordinatesOf = (edit: ReviewEdit | undefined) => edit?.geometry?.["coordinates"];

test("quick edits, undo, split, merge and their undo in one tab never conflict", async () => {
  const { api, here } = twoTabs();
  here.put("T1", fixOf(1));
  here.put("T1", fixOf(2));
  here.clear("T1");
  here.put("T1", fixOf(3));
  const parted = here.split("T1", [square(1), square(2)], []);
  here.put("T1a", fixOf(4));
  here.put("T1b", fixOf(5));
  const whole = here.unsplit("T1");
  here.put("T1", fixOf(6));
  const merged = here.merge(["T1", "T2"], square(9));
  const apart = here.unsplit("T1");
  here.put("T2", fixOf(7));
  assert.deepEqual(await Promise.all([parted, whole, merged, apart]), Array(4).fill("saved"));
  await rest();
  assert.deepEqual(here.status().conflicts, []);
  assert.equal(here.status().waiting, 0);
  assert.deepEqual(api.refused, []);
  assert.deepEqual(coordinatesOf(api.edits.get("T2")), square(7).coordinates);
});

test("a late or repeated layer between quick edits never causes a conflict", async () => {
  const { api, here } = twoTabs();
  const empty = api.layer();
  for (let round = 1; round <= 5; round += 1) {
    here.put("T1", fixOf(round));
    here.read(empty);
    await Promise.resolve();
    here.read(api.layer());
    here.put("T1", fixOf(round + 10));
    here.read({ ...empty });
    if (round % 2 === 0) await rest();
  }
  await rest();
  assert.deepEqual(here.status().conflicts, []);
  assert.deepEqual(api.refused, []);
  here.read(api.layer());
  assert.equal(here.status().local.size, 0);
});

test("an edit over the other tab's edit waits for a choice, and keep mine saves it", async () => {
  const { api, here, there } = twoTabs();
  there.put("T1", fixOf(1));
  await rest();
  here.put("T1", fixOf(2, "stroma"));
  await rest();
  assert.deepEqual(coordinatesOf(api.edits.get("T1")), square(1).coordinates);
  const [conflict] = here.status().conflicts;
  assert.ok(conflict);
  assert.deepEqual(coordinatesOf(conflict.theirs.edit ?? undefined), square(1).coordinates);
  assert.deepEqual(here.status().local.get("T1"), fixOf(2, "stroma"));
  assert.equal(here.status().waiting, 1);
  here.resolve(conflict, "mine");
  await rest();
  assert.deepEqual(here.status().conflicts, []);
  assert.deepEqual(coordinatesOf(api.edits.get("T1")), square(2).coordinates);
  here.put("T1", fixOf(3));
  await rest();
  assert.deepEqual(here.status().conflicts, []);
});

test("keep theirs shows the other tab's edit, and the next edit builds on it", async () => {
  const { api, here, there } = twoTabs();
  there.put("T1", fixOf(1));
  await rest();
  here.put("T1", fixOf(2));
  here.put("T1", fixOf(3));
  await rest();
  const [conflict, ...more] = here.status().conflicts;
  assert.ok(conflict);
  assert.deepEqual(more, []);
  assert.deepEqual(conflict.work.kind === "put" && conflict.work.fix, fixOf(3));
  here.resolve(conflict, "theirs");
  assert.deepEqual(here.status().local.get("T1")?.geometry, square(1));
  assert.deepEqual(coordinatesOf(api.edits.get("T1")), square(1).coordinates);
  here.put("T1", fixOf(4));
  await rest();
  assert.deepEqual(here.status().conflicts, []);
  assert.deepEqual(coordinatesOf(api.edits.get("T1")), square(4).coordinates);
});

test("other objects go on saving while one waits for a choice", async () => {
  const { api, here, there } = twoTabs();
  there.put("T1", fixOf(1));
  await rest();
  here.put("T1", fixOf(2));
  here.put("T2", fixOf(3));
  await rest();
  assert.equal(here.status().conflicts.length, 1);
  assert.deepEqual(coordinatesOf(api.edits.get("T2")), square(3).coordinates);
  here.put("T1", fixOf(5));
  await rest();
  const [conflict] = here.status().conflicts;
  assert.ok(conflict);
  here.resolve(conflict, "mine");
  await rest();
  assert.deepEqual(coordinatesOf(api.edits.get("T1")), square(5).coordinates);
});

test("an outline opened before the other tab's edit arrived still conflicts", async () => {
  const { api, here, there } = twoTabs();
  const opened = here.mark("T1");
  there.put("T1", fixOf(1));
  await rest();
  here.read(api.layer());
  here.put("T1", fixOf(2), opened);
  await rest();
  assert.equal(here.status().conflicts.length, 1);
  const own = here.mark("T3");
  here.put("T3", fixOf(1));
  await rest();
  here.read(api.layer());
  here.put("T3", fixOf(2), own);
  await rest();
  assert.equal(here.status().conflicts.length, 1);
});

test("undoing a split asks when the other tab changed one of its parts", async () => {
  const { api, here, there } = twoTabs();
  assert.equal(await here.split("T1", [square(1), square(2)], []), "saved");
  there.read(api.layer());
  there.put("T1a", fixOf(8));
  await rest();
  const undone = here.unsplit("T1");
  await rest();
  const [conflict] = here.status().conflicts;
  assert.ok(conflict);
  here.resolve(conflict, "theirs");
  assert.equal(await undone, "dropped");
  assert.ok(api.edits.has("T1a"));
  const again = here.unsplit("T1");
  assert.equal(await again, "saved");
  assert.equal(api.edits.size, 0);
});

test("a refused save goes back to the saved state and says so", async () => {
  const { api, here } = twoTabs();
  here.put("T1", fixOf(1));
  await rest();
  here.read(api.layer());
  api.breakNow(true);
  here.put("T1", fixOf(2));
  await rest();
  assert.deepEqual(api.refused, ["save T1"]);
  assert.equal(here.status().local.size, 0);
  api.breakNow(false);
  here.put("T1", fixOf(3));
  await rest();
  assert.deepEqual(here.status().conflicts, []);
  assert.deepEqual(coordinatesOf(api.edits.get("T1")), square(3).coordinates);
});

test("the same edit sent again after a lost answer is not a conflict", async () => {
  const { api, here } = twoTabs();
  api.loseNextAnswer();
  here.put("T1", fixOf(1));
  await rest();
  assert.deepEqual(api.refused, ["save T1"]);
  here.put("T1", fixOf(1));
  await rest();
  assert.deepEqual(here.status().conflicts, []);
  assert.equal(here.status().waiting, 0);
});

test("an outline and its undo keep a class that a decision set in another tab", async () => {
  const { api, here } = twoTabs();
  api.decideClass("C1", "stroma");
  here.reshape("C1", fixOf(1));
  await rest();
  assert.equal(api.edits.get("C1")?.class_id, "stroma");
  assert.deepEqual(coordinatesOf(api.edits.get("C1")), square(1).coordinates);
  here.reshape("C1", null);
  await rest();
  assert.equal(api.edits.get("C1")?.class_id, "stroma");
  assert.equal(api.edits.get("C1")?.geometry, null);
  assert.deepEqual(here.status().conflicts, []);
});

test("a class picked here and then an outline are both saved after keep mine", async () => {
  const { api, here, there } = twoTabs();
  there.put("T1", fixOf(1, "necrosis"));
  await rest();
  here.put("T1", { ...fixOf(1), classId: "stroma", geometry: null });
  here.reshape("T1", fixOf(2, "stroma"));
  await rest();
  const [conflict] = here.status().conflicts;
  assert.ok(conflict);
  assert.deepEqual(api.held, ["T1"]);
  assert.ok(here.holds("T1"));
  here.reshape("T1", fixOf(3, "stroma"));
  const [latest] = here.status().conflicts;
  assert.ok(latest);
  here.resolve(latest, "mine");
  await rest();
  assert.equal(api.edits.get("T1")?.class_id, "stroma");
  assert.deepEqual(coordinatesOf(api.edits.get("T1")), square(3).coordinates);
  assert.ok(!here.holds("T1"));
});

test("an outline waiting behind a class save that failed still brings the class", async () => {
  const { api, here } = twoTabs();
  api.breakNow(true);
  here.put("T1", { ...fixOf(1), classId: "stroma", geometry: null });
  here.reshape("T1", fixOf(2, "stroma"));
  await Promise.resolve();
  await Promise.resolve();
  api.breakNow(false);
  await rest();
  assert.deepEqual(api.refused, ["save T1"]);
  assert.equal(api.edits.get("T1")?.class_id, "stroma");
  assert.deepEqual(coordinatesOf(api.edits.get("T1")), square(2).coordinates);
});

test("taking back an outline behind a class save that failed keeps only the class", async () => {
  const { api, here } = twoTabs();
  api.breakNow(true);
  here.put("T1", { ...fixOf(1), classId: "stroma" });
  here.reshape("T1", { ...fixOf(1), classId: "stroma", geometry: null });
  await Promise.resolve();
  await Promise.resolve();
  api.breakNow(false);
  await rest();
  assert.equal(api.edits.get("T1")?.class_id, "stroma");
  assert.equal(api.edits.get("T1")?.geometry, null);
});
