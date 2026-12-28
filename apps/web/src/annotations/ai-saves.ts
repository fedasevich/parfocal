import type { AiOutline, AnnotationDraft, LayerObject, RemovedObject } from "@parfocal/api-client";
import {
  type AiEntry,
  type AiHistory,
  type AiState,
  dropAi,
  emptyAiHistory,
  orderOf,
  recordAi,
  redoAi,
  replaceAi,
  sameState,
  shiftedState,
  unapplyAi,
  undoAi,
  unrevertAi,
} from "./ai-edit.ts";

export type AiSaved = {
  readonly objects: readonly LayerObject[];
  readonly added: readonly LayerObject[];
};

export type AiServer = {
  readonly change: (
    states: readonly AiState[],
    added: readonly AnnotationDraft[],
    removed: readonly RemovedObject[],
  ) => Promise<AiSaved>;
  readonly confirm: (object: string, geometry: AiOutline) => Promise<LayerObject>;
  readonly keep: (saved: AiSaved, removed: readonly RemovedObject[]) => void;
  readonly refresh: () => Promise<unknown>;
  readonly drawnSaved: () => Promise<boolean>;
  readonly isConflict: (error: unknown) => boolean;
  readonly refused: (error: unknown) => void;
};

type Change = { readonly step: "do" | "undo" | "redo"; entry: AiEntry };
type Confirm = { readonly step: "confirm"; readonly object: string; readonly geometry: AiOutline };
type Job = Change | Confirm;

type Finish = {
  readonly action: () => Promise<unknown>;
  readonly done: (result: "done" | "stopped") => void;
  readonly failed: (error: unknown) => void;
};

export type AiSaves = {
  readonly history: AiHistory;
  readonly pending: ReadonlyMap<string, AiState>;
  readonly confirming: ReadonlySet<string>;
};

const goalOf = (job: Change) => (job.step === "undo" ? job.entry.before : job.entry.after);
const startOf = (job: Change) => (job.step === "undo" ? job.entry.after : job.entry.before);
const objectsOf = (job: Job) =>
  job.step === "confirm" ? [job.object] : goalOf(job).map((state) => state.object);

const withKeys = (drafts: readonly AnnotationDraft[]): AnnotationDraft[] =>
  drafts.map((draft) => ({ ...draft, client_id: crypto.randomUUID() }));

export function createAiSaves(server: () => AiServer) {
  let history = emptyAiHistory;
  let jobs: Job[] = [];
  let finish: Finish | null = null;
  let draining = false;
  const madeParts = new Map<number | null, readonly RemovedObject[]>();
  const listeners = new Set<() => void>();
  let snapshot: AiSaves = { history, pending: new Map(), confirming: new Set() };

  const publish = () => {
    const pending = new Map<string, AiState>();
    const confirming = new Set<string>();
    for (const job of jobs) {
      if (job.step === "confirm") confirming.add(job.object);
      else for (const state of goalOf(job)) pending.set(state.object, state);
    }
    snapshot = { history, pending, confirming };
    for (const listener of listeners) listener();
  };

  const swapEntry = (entry: AiEntry, next: AiEntry) => {
    history = replaceAi(history, entry, next);
    for (const job of jobs) if (job.step !== "confirm" && job.entry === entry) job.entry = next;
  };

  const moveOntoSaved = (failed: Change) => {
    const start = new Map(startOf(failed).map((state) => [state.object, state]));
    const moves = goalOf(failed).flatMap((from) => {
      const to = start.get(from.object);
      return to === undefined ? [] : [{ from, to }];
    });
    for (const job of [...jobs]) {
      if (job.step === "confirm" || job.step === "undo") continue;
      const { entry } = job;
      const before = entry.before.map(
        (state) =>
          moves.find(({ from }) => from.object === state.object && sameState(from, state))?.to ??
          state,
      );
      if (before.every((state, index) => state === entry.before[index])) continue;
      const after = entry.after.map((state) => {
        const index = entry.before.findIndex((old) => old.object === state.object);
        const [from, to] = [entry.before[index], before[index]];
        if (from === undefined || to === undefined || from === to) return state;
        const moved = shiftedState(state, from, to);
        moves.push({ from: state, to: moved });
        return moved;
      });
      const next = { ...entry, before, after };
      swapEntry(entry, next);
      const changes = after.some((state) =>
        before.some((old) => old.object === state.object && !sameState(old, state)),
      );
      if (changes || (entry.added?.length ?? 0) > 0) continue;
      jobs = jobs.filter((item) => item.step === "confirm" || item.entry !== next);
      history = dropAi(history, next);
    }
  };

  const giveUp = (failed: Job) => {
    jobs = jobs.filter((job) => job !== failed);
    if (failed.step === "confirm") return;
    const inverse = jobs.find((job) => job.step !== "confirm" && job.entry === failed.entry);
    if (inverse !== undefined) jobs = jobs.filter((job) => job !== inverse);
    else if (failed.step === "undo") history = unrevertAi(history, failed.entry);
    else history = unapplyAi(history, failed.entry);
    moveOntoSaved(failed);
  };

  const refreshed = () =>
    server()
      .refresh()
      .catch(() => undefined);

  const refuse = async (failed: Job, error: unknown) => {
    const lost = [failed];
    if (server().isConflict(error)) {
      const touched = new Set(objectsOf(failed));
      for (const job of jobs) {
        if (job === failed || !objectsOf(job).some((object) => touched.has(object))) continue;
        for (const object of objectsOf(job)) touched.add(object);
        lost.unshift(job);
      }
    }
    for (const job of lost) if (jobs.includes(job)) giveUp(job);
    finish?.done("stopped");
    finish = null;
    server().refused(error);
    publish();
    await refreshed();
  };

  const save = async (job: Job) => {
    if (job.step === "confirm") {
      const saved = await server().confirm(job.object, job.geometry);
      return () => server().keep({ objects: [saved], added: [] }, []);
    }
    const order = orderOf(job.entry);
    const removed = job.step === "undo" ? (madeParts.get(order) ?? []) : [];
    const added = job.step === "undo" ? [] : (job.entry.added ?? []);
    const saved = await server().change(goalOf(job), added, removed);
    return () => {
      if (saved.added.length > 0) madeParts.set(order, saved.added);
      if (job.step === "undo" && job.entry.added !== undefined) {
        madeParts.delete(order);
        swapEntry(job.entry, { ...job.entry, added: withKeys(job.entry.added) });
      }
      server().keep(saved, removed);
    };
  };

  const runFinish = async (now: Finish) => {
    try {
      const drawn = await server().drawnSaved();
      if (jobs.length > 0) return;
      if (drawn) await now.action();
      now.done(drawn ? "done" : "stopped");
      if (drawn) await refreshed();
    } catch (error) {
      now.failed(error);
      await refreshed();
    }
    finish = null;
  };

  const drain = async () => {
    if (draining) return;
    draining = true;
    await Promise.resolve();
    for (;;) {
      const job = jobs[0];
      if (job === undefined) {
        if (finish === null) break;
        await runFinish(finish);
        continue;
      }
      try {
        const keep = await save(job);
        jobs = jobs.filter((item) => item !== job);
        keep();
        publish();
      } catch (error) {
        await refuse(job, error);
      }
    }
    draining = false;
  };

  const push = (job: Job) => {
    jobs = [...jobs, job];
    publish();
    void drain();
  };

  return {
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    state: () => snapshot,
    status: () => ({ waiting: jobs.length }),
    edit: (entry: AiEntry) => {
      const kept = entry.added === undefined ? entry : { ...entry, added: withKeys(entry.added) };
      history = recordAi(history, kept);
      push({ step: "do", entry: kept });
    },
    undo: () => {
      const done = undoAi(history);
      if (done === null) return null;
      history = done.history;
      push({ step: "undo", entry: done.entry });
      return done.entry;
    },
    redo: () => {
      const done = redoAi(history);
      if (done === null) return null;
      history = done.history;
      push({ step: "redo", entry: done.entry });
      return done.entry;
    },
    confirm: (object: string, geometry: AiOutline) => {
      if (jobs.some((job) => objectsOf(job).includes(object))) return;
      push({ step: "confirm", object, geometry });
    },
    finish: (action: () => Promise<unknown>): Promise<"done" | "stopped" | "busy"> => {
      if (finish !== null) return Promise.resolve("busy");
      return new Promise((done, failed) => {
        finish = { action, done, failed };
        void drain();
      });
    },
  };
}
