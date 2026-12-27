import type { CountRules, StainMarkName } from "@parfocal/viewer-engine";
import type { CountEditItem, EditDraft, EditState, Mark } from "./count-model.ts";

export type CountBase = {
  readonly revision: number;
  readonly rules: CountRules;
  readonly marks: ReadonlyMap<number, StainMarkName>;
  readonly edits: readonly CountEditItem[];
};

export type Restated = { readonly key: string; readonly state: EditState };

export type Change = {
  readonly rules?: CountRules;
  readonly marks?: readonly Mark[];
  readonly drop?: readonly string[];
  readonly add?: readonly CountEditItem[];
  readonly restate?: readonly Restated[];
};

export type SaveReply = {
  readonly revision?: number | undefined;
  readonly before?: readonly Mark[] | undefined;
};

export type CountTransport = {
  readonly saveRules: (revision: number, rules: CountRules) => Promise<SaveReply>;
  readonly saveMarks: (marks: readonly Mark[]) => Promise<SaveReply>;
  readonly addEdit: (draft: EditDraft) => Promise<Omit<CountEditItem, "key"> & { id: string }>;
  readonly removeEdit: (id: string) => Promise<void>;
  readonly changeEdit: (id: string, state: EditState) => Promise<void>;
};

export type SaveProblem = "stale" | "locked" | "failed";

export type CountView = CountBase & {
  readonly saving: boolean;
  readonly failed: boolean;
  readonly undoable: number;
};

type Job = {
  readonly id: number;
  readonly change: Change;
  readonly undoes: boolean;
};

type UndoStep = { readonly job: number; change: Change };

export type StoreOptions = {
  readonly transport: CountTransport;
  readonly problemOf: (error: unknown) => SaveProblem;
  readonly onProblem: (problem: SaveProblem, change: Change) => void;
  readonly onSettled?: () => void;
};

export function applyChange(base: CountBase, change: Change): CountBase {
  let { marks, edits } = base;
  if (change.marks !== undefined && change.marks.length > 0) {
    const next = new Map(marks);
    for (const { cell, mark } of change.marks) {
      if (mark === null) next.delete(cell);
      else next.set(cell, mark);
    }
    marks = next;
  }
  if (change.drop !== undefined || change.add !== undefined) {
    const dropped = new Set(change.drop);
    const added = new Set(change.add?.map((edit) => edit.key));
    edits = [
      ...edits.filter((edit) => !dropped.has(edit.key) && !added.has(edit.key)),
      ...(change.add ?? []),
    ];
  }
  if (change.restate !== undefined) {
    const states = new Map(change.restate.map(({ key, state }) => [key, state]));
    edits = edits.map((edit) => ({ ...edit, state: states.get(edit.key) ?? edit.state }));
  }
  return { ...base, marks, edits, rules: change.rules ?? base.rules };
}

export function inverseOf(base: CountBase, change: Change): Change {
  const dropped = new Set(change.drop);
  return {
    ...(change.rules === undefined ? {} : { rules: base.rules }),
    ...(change.marks === undefined
      ? {}
      : {
          marks: change.marks.map(({ cell }) => ({ cell, mark: base.marks.get(cell) ?? null })),
        }),
    ...(change.add === undefined ? {} : { drop: change.add.map((edit) => edit.key) }),
    ...(change.restate === undefined
      ? {}
      : {
          restate: change.restate.flatMap(({ key }) =>
            base.edits.filter((edit) => edit.key === key).map(({ state }) => ({ key, state })),
          ),
        }),
    ...(change.drop === undefined
      ? {}
      : { add: base.edits.filter((edit) => dropped.has(edit.key)) }),
  };
}

export class CountStore {
  private base: CountBase;
  private jobs: readonly Job[] = [];
  private steps: UndoStep[] = [];
  private view: CountView;
  private failed = false;
  private running = false;
  private closed = false;
  private made = 0;
  private problems = 0;
  private readonly ids = new Map<string, string>();
  private readonly listeners = new Set<() => void>();
  private readonly options: StoreOptions;

  constructor(base: CountBase, options: StoreOptions) {
    this.base = base;
    this.options = options;
    this.learnIds(base);
    this.view = this.fold();
  }

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  readonly read = (): CountView => this.view;

  readonly close = (): void => {
    this.closed = true;
  };

  readonly open = (): void => {
    this.closed = false;
  };

  newKey(): string {
    this.made += 1;
    return `new-${this.made}`;
  }

  setBase(base: CountBase): void {
    if (this.jobs.length > 0) return;
    this.takeBase(base);
    this.publish();
  }

  async whenIdle(): Promise<boolean> {
    const before = this.problems;
    while (this.jobs.length > 0)
      await new Promise<void>((resolve) => {
        const stop = this.subscribe(() => {
          stop();
          resolve();
        });
      });
    return this.problems === before;
  }

  apply(change: Change): void {
    const id = ++this.made;
    this.steps.push({ job: id, change: inverseOf(this.view, change) });
    this.enqueue({ id, change, undoes: false });
  }

  undo(): Change | null {
    const step = this.steps.pop();
    if (step === undefined) return null;
    this.enqueue({ id: ++this.made, change: step.change, undoes: true });
    return step.change;
  }

  private enqueue(job: Job): void {
    this.jobs = [...this.jobs, job];
    this.publish();
    void this.run();
  }

  private learnIds(base: CountBase): void {
    for (const edit of base.edits) if (!this.ids.has(edit.key)) this.ids.set(edit.key, edit.key);
  }

  private takeBase(base: CountBase): void {
    const keyOf = new Map([...this.ids].map(([key, id]) => [id, key]));
    const edits = base.edits.map((edit) => ({ ...edit, key: keyOf.get(edit.key) ?? edit.key }));
    this.base = { ...base, edits };
    this.learnIds(this.base);
  }

  private fold(): CountView {
    const shown = this.jobs.reduce<CountBase>(
      (before, job) => applyChange(before, job.change),
      this.base,
    );
    return {
      ...shown,
      revision: this.base.revision,
      saving: this.jobs.length > 0,
      failed: this.failed,
      undoable: this.steps.length,
    };
  }

  private publish(): void {
    this.view = this.fold();
    for (const listener of this.listeners) listener();
  }

  private async run(): Promise<void> {
    if (this.running) return;
    this.running = true;
    while (this.jobs.length > 0) {
      const job = this.nextJob();
      if (job === undefined) break;
      try {
        const saved = await this.send(job);
        this.base = applyChange(this.base, saved);
        this.failed = false;
        this.jobs = this.jobs.filter((other) => other !== job);
      } catch (error) {
        this.drop(job, this.options.problemOf(error));
      }
      this.publish();
    }
    this.running = false;
    if (!this.closed) this.options.onSettled?.();
  }

  private nextJob(): Job | undefined {
    const [first, ...rest] = this.jobs;
    if (first === undefined || first.change.rules === undefined) return first;
    let last = first;
    let skipped = 0;
    for (const job of rest) {
      const only = job.change.rules !== undefined && Object.keys(job.change).length === 1;
      if (!only) break;
      last = job;
      skipped += 1;
    }
    if (skipped > 0 && Object.keys(first.change).length === 1) {
      this.jobs = this.jobs.slice(skipped);
      return last;
    }
    return first;
  }

  private drop(job: Job, problem: SaveProblem): void {
    this.failed = true;
    this.problems += 1;
    const lost = (other: Job) =>
      other === job ||
      problem === "locked" ||
      (problem === "stale" && other.change.rules !== undefined);
    const gone = new Set(this.jobs.filter(lost).map((other) => other.id));
    this.jobs = this.jobs.filter((other) => !gone.has(other.id));
    this.steps =
      problem === "locked"
        ? []
        : this.steps.filter(
            (step) =>
              !gone.has(step.job) && !(problem === "stale" && step.change.rules !== undefined),
          );
    this.options.onProblem(problem, job.change);
  }

  private async send(job: Job): Promise<Change> {
    const { transport } = this.options;
    const { rules, marks, drop, add, restate } = job.change;
    if (rules !== undefined) {
      const { revision } = await transport.saveRules(this.base.revision, rules);
      this.base = { ...this.base, revision: revision ?? this.base.revision + 1 };
    }
    if (marks !== undefined && marks.length > 0) {
      const { before, revision } = await transport.saveMarks(marks);
      if (revision !== undefined) this.base = { ...this.base, revision };
      const step = this.steps.find((item) => item.job === job.id);
      if (step !== undefined && before !== undefined)
        step.change = { ...step.change, marks: before };
    }
    for (const { key, state } of restate ?? []) {
      const id = this.ids.get(key);
      if (id !== undefined) await transport.changeEdit(id, state);
    }
    for (const key of drop ?? []) {
      const id = this.ids.get(key);
      if (id === undefined) continue;
      await transport.removeEdit(id);
      this.ids.delete(key);
      this.base = applyChange(this.base, { drop: [key] });
    }
    const made: CountEditItem[] = [];
    for (const { key, kind, outline, hides, state } of add ?? []) {
      const { id, ...edit } = await transport.addEdit({ kind, outline, hides, state });
      this.ids.set(key, id);
      const item = { ...edit, key };
      this.base = applyChange(this.base, { add: [item] });
      made.push(item);
    }
    return { ...job.change, ...(add === undefined ? {} : { add: made }) };
  }
}
