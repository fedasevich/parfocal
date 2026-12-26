import type {
  ClearedReviewEdit,
  EditDraft,
  ReviewEdit,
  SavedReviewEdit,
} from "@parfocal/api-client";
import type { Ring } from "../annotations/ai-edit.ts";
import type { Whole } from "../annotations/whole-shape.ts";
import { fixOfEdit, type ReviewFix } from "./review-fates.ts";

type Versions = Readonly<Record<string, number>>;

export type ReviewEditState = {
  readonly object: string;
  readonly edit: ReviewEdit | null;
  readonly versions: Versions;
};

export type LayerFacts = {
  readonly edits: readonly ReviewEdit[];
  readonly versions: Versions;
};

export type ReviewEditServer = {
  readonly save: (object: string, draft: EditDraft) => Promise<Pick<SavedReviewEdit, "versions">>;
  readonly clear: (
    object: string,
    version: number,
    keepClass: boolean,
  ) => Promise<ClearedReviewEdit>;
  readonly split: (
    object: string,
    parts: readonly Whole[],
    version: number,
  ) => Promise<Pick<SavedReviewEdit, "versions">>;
  readonly merge: (
    objects: readonly string[],
    outline: Whole,
    versions: Versions,
  ) => Promise<Pick<SavedReviewEdit, "versions">>;
  readonly conflictOf: (error: unknown) => ReviewEditState | null;
  readonly originalOf: (object: string) => Ring;
  readonly refresh: (objects: readonly string[]) => void;
  readonly refused: (object: string, error: unknown, what: "save" | "restore") => void;
  readonly held: (object: string) => void;
};

export type Regrouped = "saved" | "refused" | "dropped";

export type ReviewWork =
  | {
      readonly kind: "put";
      readonly object: string;
      readonly fix: ReviewFix;
      readonly behind: number;
      readonly keepClass: boolean;
    }
  | {
      readonly kind: "clear";
      readonly object: string;
      readonly fix: ReviewFix | null;
      readonly behind: number;
      readonly keepClass: boolean;
    }
  | {
      readonly kind: "split";
      readonly object: string;
      readonly outline: Ring;
      readonly parts: readonly Whole[];
      readonly settle: (result: Regrouped) => void;
    }
  | {
      readonly kind: "merge";
      readonly object: string;
      readonly objects: readonly string[];
      readonly outline: Whole;
      readonly settle: (result: Regrouped) => void;
    }
  | {
      readonly kind: "unsplit";
      readonly object: string;
      readonly behind: number;
      readonly settle: (result: Regrouped) => void;
    };

export type ReviewEditConflict = {
  readonly work: ReviewWork;
  readonly theirs: ReviewEditState;
  readonly original: Ring;
};

export type ReviewEditSnapshot = {
  readonly local: ReadonlyMap<string, ReviewFix | null>;
  readonly conflicts: readonly ReviewEditConflict[];
  readonly waiting: number;
};

export const idleReviewEdits: ReviewEditSnapshot = {
  local: new Map(),
  conflicts: [],
  waiting: 0,
};

const parentOf = (object: string) => object.replace(/[a-z]+$/, "");

export const versionOf = (object: string, versions: ReadonlyMap<string, number>): number => {
  let sum = 0;
  for (const [name, count] of versions) {
    if (parentOf(name) === parentOf(object) && name.startsWith(object)) sum += count;
  }
  return sum;
};

const objectsOf = (work: ReviewWork): readonly string[] =>
  work.kind === "merge" ? work.objects : [work.object];

const settleWork = (work: ReviewWork, result: Regrouped) => {
  if ("settle" in work) work.settle(result);
};

const numbersIn = (value: unknown): number[] =>
  typeof value === "number" ? [value] : Array.isArray(value) ? value.flatMap(numbersIn) : [];

function sameShape(left: unknown, right: unknown): boolean {
  if (!left || !right) return !left && !right;
  const [a, b] = [left, right].map(
    (shape) => shape as { readonly type?: unknown; readonly coordinates?: unknown },
  );
  const [first, second] = [numbersIn(a?.coordinates), numbersIn(b?.coordinates)];
  return (
    a?.type === b?.type &&
    first.length === second.length &&
    first.every((value, index) => Math.abs(value - (second[index] ?? 0)) < 1e-6)
  );
}

const alreadySaved = (work: ReviewWork, { edit }: ReviewEditState): boolean =>
  work.kind === "put" &&
  edit !== null &&
  edit.retired === null &&
  (work.keepClass || edit.class_id === work.fix.classId) &&
  edit.deleted === work.fix.deleted &&
  sameShape(edit.geometry, work.fix.geometry);

function withClassOf(earlier: ReviewWork, later: ReviewWork): ReviewWork {
  if (earlier.object !== later.object) return later;
  if (earlier.kind !== "put" && earlier.kind !== "clear") return later;
  if (later.kind !== "put" && later.kind !== "clear") return later;
  if (earlier.keepClass || !later.keepClass) return later;
  const classId = earlier.fix?.classId ?? null;
  if (later.kind === "put") return { ...later, fix: { ...later.fix, classId }, keepClass: false };
  if (earlier.fix === null || classId === null) return { ...later, fix: null, keepClass: false };
  const fix = { ...earlier.fix, geometry: null, deleted: false };
  return { ...later, kind: "put", fix, keepClass: false };
}

export type ReviewEditSaves = ReturnType<typeof createReviewEditSaves>;

export function createReviewEditSaves(server: () => ReviewEditServer) {
  const local = new Map<string, ReviewFix | null>();
  const known = new Map<string, number>();
  const elsewhere = new Map<string, number>();
  const listeners = new Set<() => void>();
  let queue: ReviewWork[] = [];
  let conflicts: readonly ReviewEditConflict[] = [];
  let layer: LayerFacts | null = null;
  let draining = false;
  let snapshot = idleReviewEdits;

  const publish = () => {
    snapshot = { local: new Map(local), conflicts, waiting: queue.length + conflicts.length };
    for (const listener of listeners) listener();
  };

  const touches = (work: ReviewWork, roots: ReadonlySet<string>) =>
    objectsOf(work).some((object) => roots.has(parentOf(object)));
  const rootsOf = (work: ReviewWork) => new Set(objectsOf(work).map(parentOf));

  const heldRoots = () => {
    const held = new Set<string>();
    for (const work of [...queue, ...conflicts.map((conflict) => conflict.work)])
      for (const root of rootsOf(work)) held.add(root);
    return held;
  };

  const learn = (versions: Versions) => {
    for (const [name, count] of Object.entries(versions)) known.set(name, count);
  };

  const learnElsewhere = (versions: Versions) => {
    for (const [name, count] of Object.entries(versions)) {
      const more = count - (known.get(name) ?? 0);
      if (more > 0) elsewhere.set(name, (elsewhere.get(name) ?? 0) + more);
    }
    learn(versions);
  };

  const adopt = () => {
    if (layer === null) return;
    const held = heldRoots();
    const { versions } = layer;
    const names = new Set([...Object.keys(versions), ...known.keys(), ...local.keys()]);
    const roots = new Set([...names].map(parentOf));
    for (const root of roots) {
      if (held.has(root)) continue;
      const family = [...names].filter((name) => parentOf(name) === root);
      if (family.some((name) => (versions[name] ?? 0) < (known.get(name) ?? 0))) continue;
      learnElsewhere(Object.fromEntries(family.map((name) => [name, versions[name] ?? 0])));
      for (const name of family) local.delete(name);
    }
  };

  const forget = (work: ReviewWork) => {
    for (const object of objectsOf(work)) local.delete(object);
  };

  const send = (work: ReviewWork) => {
    const behind = "behind" in work ? work.behind : 0;
    const version = Math.max(0, versionOf(work.object, known) - behind);
    switch (work.kind) {
      case "put":
        return server().save(work.object, {
          class_id: work.keepClass ? null : work.fix.classId,
          geometry: work.fix.geometry ?? null,
          deleted: work.fix.deleted,
          keep_class: work.keepClass,
          version,
        });
      case "split":
        return server().split(work.object, work.parts, version);
      case "merge":
        return server().merge(
          work.objects,
          work.outline,
          Object.fromEntries(work.objects.map((object) => [object, versionOf(object, known)])),
        );
      case "clear":
        return server().clear(work.object, version, work.keepClass);
      case "unsplit":
        return server().clear(work.object, version, false);
    }
  };

  const hold = (work: ReviewWork, theirs: ReviewEditState) => {
    const roots = rootsOf(work);
    let mine = work;
    queue = queue.filter((later) => {
      if (!touches(later, roots)) return true;
      const replaces =
        later.object === mine.object && (later.kind === "put" || later.kind === "clear");
      if (replaces) {
        settleWork(mine, "refused");
        mine = withClassOf(mine, later);
      } else {
        settleWork(later, "refused");
      }
      return false;
    });
    const original = server().originalOf(theirs.object);
    conflicts = [...conflicts, { work: mine, theirs, original }];
    if (mine.kind === "put" || mine.kind === "clear") show(mine);
    for (const object of objectsOf(mine)) server().held(object);
  };

  const run = async (work: ReviewWork) => {
    try {
      const saved = await send(work);
      queue = queue.filter((item) => item !== work);
      learn(saved.versions);
      if (work.kind !== "put" && work.kind !== "clear") forget(work);
      settleWork(work, "saved");
    } catch (error) {
      queue = queue.filter((item) => item !== work);
      const theirs = server().conflictOf(error);
      if (theirs !== null && alreadySaved(work, theirs)) {
        learnElsewhere(theirs.versions);
      } else if (theirs !== null) {
        hold(work, theirs);
      } else {
        const roots = rootsOf(work);
        forget(work);
        for (const name of [...known.keys()]) if (roots.has(parentOf(name))) known.delete(name);
        const next = queue.findIndex((later) => later.object === work.object);
        queue = queue.map((later, index) => (index === next ? withClassOf(work, later) : later));
        for (const later of queue) if (later.object === work.object) show(later);
        settleWork(work, "refused");
        if (work.kind === "put") server().refused(work.object, error, "save");
        if (work.kind === "clear") server().refused(work.object, error, "restore");
        if (layer !== null)
          learn(
            Object.fromEntries(
              Object.entries(layer.versions).filter(([name]) => roots.has(parentOf(name))),
            ),
          );
      }
    }
    adopt();
    publish();
    server().refresh(objectsOf(work));
  };

  const drain = async () => {
    if (draining) return;
    draining = true;
    for (let work = queue[0]; work !== undefined; work = queue[0]) await run(work);
    draining = false;
  };

  const show = (work: ReviewWork) => {
    if (work.kind === "put" || work.kind === "clear") local.set(work.object, work.fix);
  };

  const push = (work: ReviewWork) => {
    const roots = rootsOf(work);
    const open = conflicts.find((conflict) => touches(conflict.work, roots));
    if (open === undefined) {
      queue = [...queue, work];
      show(work);
      publish();
      void drain();
      return;
    }
    if (open.work.object !== work.object || "settle" in work) {
      settleWork(work, "refused");
      if (work.kind === "put") server().refused(work.object, null, "save");
      if (work.kind === "clear") server().refused(work.object, null, "restore");
      return;
    }
    settleWork(open.work, "refused");
    const mine = withClassOf(open.work, work);
    conflicts = conflicts.map((item) => (item === open ? { ...open, work: mine } : item));
    show(mine);
    server().held(mine.object);
    publish();
  };

  const resolve = (conflict: ReviewEditConflict, choice: "mine" | "theirs") => {
    if (!conflicts.includes(conflict)) return;
    conflicts = conflicts.filter((item) => item !== conflict);
    const { work, theirs } = conflict;
    learnElsewhere(theirs.versions);
    if (choice === "mine") {
      const again = "behind" in work ? { ...work, behind: 0 } : work;
      queue = [...queue, again];
      show(again);
      publish();
      void drain();
      return;
    }
    forget(work);
    if (theirs.edit === null || theirs.edit.retired === null)
      local.set(theirs.object, theirs.edit === null ? null : fixOfEdit(theirs.edit));
    settleWork(work, "dropped");
    adopt();
    publish();
    server().refresh(objectsOf(work));
  };

  const mark = (object: string) => versionOf(object, elsewhere);
  const behindOf = (object: string, since: number | undefined) =>
    since === undefined ? 0 : Math.max(0, mark(object) - since);

  const regroup = (make: (settle: (result: Regrouped) => void) => ReviewWork) =>
    new Promise<Regrouped>((settle) => push(make(settle)));

  return {
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    status: () => snapshot,
    read: (next: LayerFacts) => {
      if (layer === next) return;
      layer = next;
      adopt();
      publish();
    },
    mark,
    holds: (object: string) =>
      conflicts.some(({ work }) => touches(work, new Set([parentOf(object)]))),
    put: (object: string, fix: ReviewFix, since?: number) =>
      push({ kind: "put", object, fix, behind: behindOf(object, since), keepClass: false }),
    clear: (object: string, since?: number) =>
      push({
        kind: "clear",
        object,
        fix: null,
        behind: behindOf(object, since),
        keepClass: false,
      }),
    reshape: (object: string, fix: ReviewFix | null, since?: number) => {
      const behind = behindOf(object, since);
      if (fix?.deleted) push({ kind: "put", object, fix, behind, keepClass: false });
      else if (fix?.geometry) push({ kind: "put", object, fix, behind, keepClass: true });
      else {
        const left = fix?.classId ? fix : null;
        push({ kind: "clear", object, fix: left, behind, keepClass: true });
      }
    },
    split: (object: string, parts: readonly Whole[], outline: Ring) =>
      regroup((settle) => ({ kind: "split", object, outline, parts, settle })),
    merge: (objects: readonly string[], outline: Whole) =>
      regroup((settle) => ({
        kind: "merge",
        object: objects[0] ?? "",
        objects,
        outline,
        settle,
      })),
    unsplit: (object: string, since?: number) =>
      regroup((settle) => ({
        kind: "unsplit",
        object,
        behind: behindOf(object, since),
        settle,
      })),
    resolve,
  };
}
