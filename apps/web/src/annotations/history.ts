import { type AnnotationDocument, removeShapes } from "./document.ts";
import { nextEditOrder } from "./edit-order.ts";
import type { Shape, ShapeId } from "./shapes.ts";

export type EntryId = number;

export interface HistoryEntry {
  readonly id: EntryId;
  readonly label: string;
  readonly before: AnnotationDocument;
  readonly after: AnnotationDocument;
  readonly order: number;
}

export interface History {
  readonly entries: readonly HistoryEntry[];
  readonly cursor: number;
  readonly nextId: EntryId;
}

export type Transient = {
  readonly draft: number;
  readonly prompts: number;
};

export type UndoTarget = "draft" | "prompt" | "edit" | "none";

export type Applied = {
  readonly history: History;
  readonly document: AnnotationDocument;
  readonly label: string;
};

export const historyLimit = 200;

export function createHistory(): History {
  return { entries: [], cursor: 0, nextId: 1 };
}

export function canUndo(history: History): boolean {
  return history.cursor > 0;
}

export function canRedo(history: History): boolean {
  return history.cursor < history.entries.length;
}

export function undoTarget(history: History, transient: Transient): UndoTarget {
  if (transient.draft > 0) return "draft";
  if (transient.prompts > 0) return "prompt";
  return canUndo(history) ? "edit" : "none";
}

export function record(
  history: History,
  before: AnnotationDocument,
  after: AnnotationDocument,
  label: string,
): { history: History; id: EntryId | null } {
  if (before === after) return { history, id: null };
  const id = history.nextId;
  const entry = { id, label, before, after, order: nextEditOrder() };
  const entries = [...history.entries.slice(0, history.cursor), entry];
  const kept = entries.slice(Math.max(0, entries.length - historyLimit));
  return { history: { entries: kept, cursor: kept.length, nextId: id + 1 }, id };
}

export const undoOrder = (history: History) => history.entries[history.cursor - 1]?.order ?? null;

export const redoOrder = (history: History) => history.entries[history.cursor]?.order ?? null;

export function undo(history: History): Applied | null {
  const entry = history.entries[history.cursor - 1];
  if (entry === undefined) return null;
  return {
    history: { ...history, cursor: history.cursor - 1 },
    document: entry.before,
    label: entry.label,
  };
}

export function redo(history: History): Applied | null {
  const entry = history.entries[history.cursor];
  if (entry === undefined) return null;
  return {
    history: { ...history, cursor: history.cursor + 1 },
    document: entry.after,
    label: entry.label,
  };
}

export function fold(
  history: History,
  id: EntryId,
  change: (doc: AnnotationDocument) => AnnotationDocument,
): { history: History; document: AnnotationDocument | null } {
  const index = history.entries.findIndex((entry) => entry.id === id);
  if (index < 0) return { history, document: null };
  const entries = history.entries.map((entry, position) => {
    if (position < index) return entry;
    if (position === index) return { ...entry, after: change(entry.after) };
    return { ...entry, before: change(entry.before), after: change(entry.after) };
  });
  const head = entries[history.cursor - 1];
  const live = index < history.cursor && head !== undefined ? head.after : null;
  return { history: { ...history, entries }, document: live };
}

const sameEntries = <Key, Value>(
  left: ReadonlyMap<Key, Value> | undefined,
  right: ReadonlyMap<Key, Value> | undefined,
): boolean =>
  left === right ||
  ((left?.size ?? 0) === (right?.size ?? 0) &&
    [...(left ?? [])].every(([key, value]) => right?.get(key) === value));

const sameDocument = (left: AnnotationDocument, right: AnnotationDocument): boolean =>
  left === right ||
  (left.runs === right.runs &&
    left.dismissed === right.dismissed &&
    left.learner === right.learner &&
    sameEntries(left.shapes, right.shapes) &&
    sameEntries(left.groups, right.groups) &&
    sameEntries(left.promoted, right.promoted) &&
    sameEntries(left.pins, right.pins) &&
    sameEntries(left.items, right.items));

export function carryServerChanges(
  history: History,
  before: AnnotationDocument,
  after: AnnotationDocument,
): History {
  if (history.entries.length === 0 || before === after) return history;
  const removed = [...before.shapes.keys()].filter((id) => !after.shapes.has(id));
  const added: Shape[] = [];
  const edited: Shape[] = [];
  for (const [id, shape] of after.shapes) {
    const known = before.shapes.get(id);
    if (known === undefined) added.push(shape);
    else if (known !== shape) edited.push(shape);
  }
  const regrouped = new Map<string, Shape>();
  const inGroup = (shape: Shape, groupId: Shape["groupId"]): Shape => {
    if (shape.groupId === groupId) return shape;
    const key = `${shape.id}/${groupId}`;
    const known = regrouped.get(key) ?? { ...shape, groupId };
    regrouped.set(key, known);
    return known;
  };
  const carried = new Map<AnnotationDocument, AnnotationDocument>();
  const carry = (doc: AnnotationDocument): AnnotationDocument => {
    const done = carried.get(doc);
    if (done !== undefined) return done;
    const kept = removeShapes(
      doc,
      removed.filter((id) => doc.shapes.has(id)),
    );
    const shapes = new Map<ShapeId, Shape>(kept.shapes);
    for (const shape of added) shapes.set(shape.id, shape);
    for (const shape of edited) {
      const held = shapes.get(shape.id);
      if (held !== undefined) shapes.set(shape.id, inGroup(shape, held.groupId));
    }
    const next = {
      ...kept,
      shapes,
      nextShapeId: Math.max(doc.nextShapeId, after.nextShapeId),
    };
    carried.set(doc, next);
    return next;
  };
  let { cursor } = history;
  const entries = history.entries.flatMap((entry, position) => {
    const next = { ...entry, before: carry(entry.before), after: carry(entry.after) };
    if (!sameDocument(next.before, next.after)) return [next];
    if (position < history.cursor) cursor -= 1;
    return [];
  });
  return { ...history, entries, cursor };
}
