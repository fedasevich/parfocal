import type { SavedLearner } from "@parfocal/viewer-engine";
import { hasPiece, type ModelRun, pieceConfidence, pieceRing } from "./runs.ts";
import {
  boundsOf,
  type Geometry,
  type GroupId,
  InvalidShapeError,
  type OutlineTyping,
  type Provenance,
  type ReviewState,
  type RunId,
  type SavedKind,
  type Shape,
  type ShapeId,
  type ShapeKind,
  singleRing,
  translateGeometry,
  validateGeometry,
} from "./shapes.ts";

export interface Group {
  readonly id: GroupId;
  readonly name: string;
  readonly parentId: GroupId | null;
  readonly color: readonly [number, number, number] | null;
  readonly hidden: boolean;
  readonly locked: boolean;
  readonly rank?: number;
}

export interface LayerItem {
  readonly name: string | null;
  readonly hidden: boolean;
  readonly locked: boolean;
  readonly rank: number | null;
}

export interface AnnotationDocument {
  readonly shapes: ReadonlyMap<ShapeId, Shape>;
  readonly groups: ReadonlyMap<GroupId, Group>;
  readonly runs: ReadonlyMap<RunId, ModelRun>;
  readonly promoted: ReadonlyMap<string, ShapeId>;
  readonly dismissed: ReadonlySet<string>;
  readonly pins: ReadonlyMap<string, PinPlacement>;
  readonly nextShapeId: ShapeId;
  readonly nextGroupId: GroupId;
  readonly learner?: SavedLearner;
  readonly items?: ReadonlyMap<ShapeId, LayerItem>;
  readonly unseen?: ReadonlySet<ShapeId>;
}

export function withLearner(doc: AnnotationDocument, learner: SavedLearner): AnnotationDocument {
  return { ...doc, learner };
}

export interface PinPlacement {
  readonly shapeId: ShapeId | null;
  readonly offset: { readonly x: number; readonly y: number };
}

export interface NewShape {
  readonly kind: ShapeKind;
  readonly points: Float32Array;
  readonly ringStarts?: Uint32Array;
  readonly classKey?: string | null;
  readonly groupId?: GroupId | null;
  readonly text?: string | null;
  readonly reviewState?: ReviewState;
  readonly savedKind?: SavedKind;
}

export interface ShapePatch {
  readonly kind?: ShapeKind;
  readonly geometry?: Geometry;
  readonly classKey?: string | null;
  readonly groupId?: GroupId | null;
  readonly text?: string | null;
  readonly reviewState?: ReviewState;
}

export interface GroupPatch {
  readonly name?: string;
  readonly parentId?: GroupId | null;
  readonly color?: readonly [number, number, number] | null;
  readonly hidden?: boolean;
  readonly locked?: boolean;
  readonly rank?: number;
}

export interface PromotionPatch {
  readonly classKey?: string | null;
  readonly groupId?: GroupId | null;
  readonly reviewState?: ReviewState;
}

export interface ShapeChange {
  readonly document: AnnotationDocument;
  readonly shape: Shape;
}

export class UnknownEntryError extends Error {
  constructor(what: string, id: number) {
    super(`No ${what} ${id} in the document`);
    this.name = "UnknownEntryError";
  }
}

export const maxGroupDepth = 64;

export function createDocument(): AnnotationDocument {
  return {
    shapes: new Map(),
    groups: new Map(),
    runs: new Map(),
    promoted: new Map(),
    dismissed: new Set(),
    pins: new Map(),
    nextShapeId: 1,
    nextGroupId: 1,
  };
}

export function pieceKey(runId: RunId, piece: number): string {
  return `${runId}:${piece}`;
}

function requireShape(doc: AnnotationDocument, id: ShapeId): Shape {
  const shape = doc.shapes.get(id);
  if (!shape) throw new UnknownEntryError("shape", id);
  return shape;
}

function requireGroup(doc: AnnotationDocument, id: GroupId | null): void {
  if (id !== null && !doc.groups.has(id)) throw new UnknownEntryError("group", id);
}

function requireText(kind: ShapeKind, text: string | null): void {
  if (kind === "text" && (text === null || text.trim() === "")) {
    throw new InvalidShapeError("text needs words to show");
  }
  if (kind !== "text" && text !== null) {
    throw new InvalidShapeError(`${kind} carries no text`);
  }
}

function withShapes(doc: AnnotationDocument, changed: readonly Shape[]): AnnotationDocument {
  const shapes = new Map(doc.shapes);
  for (const shape of changed) shapes.set(shape.id, shape);
  return { ...doc, shapes };
}

const withShape = (doc: AnnotationDocument, shape: Shape) => withShapes(doc, [shape]);

function buildShape(
  id: ShapeId,
  input: NewShape,
  provenance: Provenance,
  threadIds: readonly string[] = [],
): Shape {
  const geometry = {
    points: input.points,
    ringStarts: input.ringStarts ?? singleRing(input.points).ringStarts,
  };
  validateGeometry(input.kind, geometry);
  const text = input.text ?? null;
  requireText(input.kind, text);
  return {
    id,
    kind: input.kind,
    points: geometry.points,
    ringStarts: geometry.ringStarts,
    classKey: input.classKey ?? null,
    groupId: input.groupId ?? null,
    text,
    provenance,
    reviewState: input.reviewState ?? "unreviewed",
    threadIds,
    bounds: boundsOf(geometry.points),
    ...(input.savedKind === undefined ? {} : { savedKind: input.savedKind }),
  };
}

export function addShape(doc: AnnotationDocument, input: NewShape): ShapeChange {
  requireGroup(doc, input.groupId ?? null);
  const shape = buildShape(doc.nextShapeId, input, { kind: "human" });
  return {
    document: { ...withShape(doc, shape), nextShapeId: shape.id + 1 },
    shape,
  };
}

export function addShapes(
  doc: AnnotationDocument,
  inputs: readonly NewShape[],
): { readonly document: AnnotationDocument; readonly shapes: readonly Shape[] } {
  const shapes = inputs.map((input, index) => {
    requireGroup(doc, input.groupId ?? null);
    return buildShape(doc.nextShapeId + index, input, { kind: "human" });
  });
  return {
    document: { ...withShapes(doc, shapes), nextShapeId: doc.nextShapeId + shapes.length },
    shapes,
  };
}

export function addRestoredShape(
  doc: AnnotationDocument,
  input: NewShape,
  provenance: Provenance,
  threadIds: readonly string[],
): ShapeChange {
  requireGroup(doc, input.groupId ?? null);
  const shape = buildShape(doc.nextShapeId, input, provenance, threadIds);
  return {
    document: { ...withShape(doc, shape), nextShapeId: shape.id + 1 },
    shape,
  };
}

export function placePin(
  doc: AnnotationDocument,
  threadId: string,
  pin: PinPlacement,
): AnnotationDocument {
  if (pin.shapeId !== null) requireShape(doc, pin.shapeId);
  const pins = new Map(doc.pins);
  pins.set(threadId, pin);
  return { ...doc, pins };
}

function patchedShape(doc: AnnotationDocument, id: ShapeId, patch: ShapePatch): Shape {
  const current = requireShape(doc, id);
  if (patch.groupId !== undefined) requireGroup(doc, patch.groupId);

  const geometry = patch.geometry ?? current;
  const kind = patch.kind ?? current.kind;
  if (patch.geometry) validateGeometry(kind, patch.geometry);
  const text = patch.text === undefined ? current.text : patch.text;
  requireText(kind, text);

  const provenance: Provenance =
    patch.geometry && current.provenance.kind === "model"
      ? { ...current.provenance, edited: true }
      : current.provenance;

  return {
    ...current,
    kind,
    points: geometry.points,
    ringStarts: geometry.ringStarts,
    bounds: patch.geometry ? boundsOf(geometry.points) : current.bounds,
    classKey: patch.classKey === undefined ? current.classKey : patch.classKey,
    groupId: patch.groupId === undefined ? current.groupId : patch.groupId,
    text,
    reviewState: patch.reviewState ?? current.reviewState,
    provenance,
  };
}

export function updateShape(doc: AnnotationDocument, id: ShapeId, patch: ShapePatch): ShapeChange {
  const shape = patchedShape(doc, id, patch);
  return { document: withShape(doc, shape), shape };
}

export function updateShapes(
  doc: AnnotationDocument,
  patches: ReadonlyMap<ShapeId, ShapePatch>,
): AnnotationDocument {
  if (patches.size === 0) return doc;
  return withShapes(
    doc,
    [...patches].map(([id, patch]) => patchedShape(doc, id, patch)),
  );
}

export function typeShape(
  doc: AnnotationDocument,
  id: ShapeId,
  typing: OutlineTyping,
  classKey: string | null,
): ShapeChange {
  const current = requireShape(doc, id);
  if (current.provenance.kind !== "model") return { document: doc, shape: current };
  const shape: Shape = { ...current, classKey, provenance: { ...current.provenance, typing } };
  return { document: withShape(doc, shape), shape };
}

export function moveShape(
  doc: AnnotationDocument,
  id: ShapeId,
  dx: number,
  dy: number,
): ShapeChange {
  return updateShape(doc, id, { geometry: translateGeometry(requireShape(doc, id), dx, dy) });
}

export function removeShapes(doc: AnnotationDocument, ids: Iterable<ShapeId>): AnnotationDocument {
  const removed = [...new Set(ids)].map((id) => requireShape(doc, id));
  if (removed.length === 0) return doc;
  const shapes = new Map(doc.shapes);
  for (const shape of removed) shapes.delete(shape.id);
  const kept = withoutItems(doc, removed);
  const pieces = removed.flatMap(({ provenance }) =>
    provenance.kind === "model" ? [pieceKey(provenance.runId, provenance.piece)] : [],
  );
  if (pieces.length === 0) return { ...kept, shapes };
  const promoted = new Map(doc.promoted);
  for (const piece of pieces) promoted.delete(piece);
  return { ...kept, shapes, promoted };
}

export const removeShape = (doc: AnnotationDocument, id: ShapeId): AnnotationDocument =>
  removeShapes(doc, [id]);

export function linkThread(doc: AnnotationDocument, id: ShapeId, threadId: string): ShapeChange {
  const current = requireShape(doc, id);
  if (current.threadIds.includes(threadId)) return { document: doc, shape: current };
  const shape = { ...current, threadIds: [...current.threadIds, threadId] };
  return { document: withShape(doc, shape), shape };
}

export function unlinkThread(doc: AnnotationDocument, id: ShapeId, threadId: string): ShapeChange {
  const current = requireShape(doc, id);
  if (!current.threadIds.includes(threadId)) return { document: doc, shape: current };
  const shape = { ...current, threadIds: current.threadIds.filter((entry) => entry !== threadId) };
  return { document: withShape(doc, shape), shape };
}

export function getShape(doc: AnnotationDocument, id: ShapeId): Shape | undefined {
  return doc.shapes.get(id);
}

export function listShapes(doc: AnnotationDocument): Shape[] {
  return [...doc.shapes.values()];
}

export function shapesOfThread(doc: AnnotationDocument, threadId: string): Shape[] {
  return listShapes(doc).filter((shape) => shape.threadIds.includes(threadId));
}

export function addGroup(
  doc: AnnotationDocument,
  name: string,
  patch: Omit<GroupPatch, "name"> = {},
): { document: AnnotationDocument; group: Group } {
  requireGroup(doc, patch.parentId ?? null);
  const group: Group = {
    id: doc.nextGroupId,
    name,
    parentId: patch.parentId ?? null,
    color: patch.color ?? null,
    hidden: patch.hidden ?? false,
    locked: patch.locked ?? false,
    ...(patch.rank === undefined ? {} : { rank: patch.rank }),
  };
  const groups = new Map(doc.groups);
  groups.set(group.id, group);
  return { document: { ...doc, groups, nextGroupId: group.id + 1 }, group };
}

export function updateGroup(
  doc: AnnotationDocument,
  id: GroupId,
  patch: GroupPatch,
): { document: AnnotationDocument; group: Group } {
  const current = doc.groups.get(id);
  if (!current) throw new UnknownEntryError("group", id);
  if (patch.parentId !== undefined) {
    requireGroup(doc, patch.parentId);
    if (patch.parentId !== null && groupChain(doc, patch.parentId).some((g) => g.id === id)) {
      throw new RangeError("A group cannot sit inside itself");
    }
  }
  const group: Group = { ...current, ...patch };
  const groups = new Map(doc.groups);
  groups.set(id, group);
  return { document: { ...doc, groups }, group };
}

export function removeGroup(doc: AnnotationDocument, id: GroupId): AnnotationDocument {
  const removed = doc.groups.get(id);
  if (!removed) throw new UnknownEntryError("group", id);
  const groups = new Map(doc.groups);
  groups.delete(id);
  for (const group of doc.groups.values()) {
    if (group.parentId === id) groups.set(group.id, { ...group, parentId: removed.parentId });
  }
  const shapes = new Map(doc.shapes);
  for (const shape of doc.shapes.values()) {
    if (shape.groupId === id) shapes.set(shape.id, { ...shape, groupId: removed.parentId });
  }
  return { ...doc, groups, shapes };
}

export function groupChain(doc: AnnotationDocument, id: GroupId | null): Group[] {
  const chain: Group[] = [];
  const seen = new Set<GroupId>();
  let cursor = id;
  while (cursor !== null && chain.length < maxGroupDepth && !seen.has(cursor)) {
    seen.add(cursor);
    const group = doc.groups.get(cursor);
    if (!group) break;
    chain.push(group);
    cursor = group.parentId;
  }
  return chain;
}

export function groupPath(doc: AnnotationDocument, id: GroupId | null): string {
  return groupChain(doc, id)
    .reverse()
    .map((group) => group.name)
    .join(" / ");
}

function withoutItems(doc: AnnotationDocument, removed: readonly Shape[]): AnnotationDocument {
  if (doc.items === undefined || !removed.some(({ id }) => doc.items?.has(id))) return doc;
  const items = new Map(doc.items);
  for (const { id } of removed) items.delete(id);
  return { ...doc, items };
}

export const noItem: LayerItem = { name: null, hidden: false, locked: false, rank: null };

export function itemOf(doc: AnnotationDocument, id: ShapeId): LayerItem {
  return doc.items?.get(id) ?? noItem;
}

export function isShapeHidden(doc: AnnotationDocument, shape: Shape): boolean {
  if (doc.unseen?.has(shape.id) || doc.items?.get(shape.id)?.hidden === true) return true;
  return groupChain(doc, shape.groupId).some((group) => group.hidden);
}

export function isShapeLocked(doc: AnnotationDocument, shape: Shape): boolean {
  if (doc.items?.get(shape.id)?.locked === true) return true;
  return groupChain(doc, shape.groupId).some((group) => group.locked);
}

export function withoutUnseen(doc: AnnotationDocument): AnnotationDocument {
  if (doc.unseen === undefined) return doc;
  const { unseen: _unseen, ...rest } = doc;
  return rest;
}

export function withClassesUnseen(
  doc: AnnotationDocument,
  classIds: ReadonlySet<string>,
  kept: readonly ShapeId[],
): AnnotationDocument {
  const unseen = new Set(
    listShapes(doc)
      .filter(
        ({ id, classKey }) => classKey !== null && classIds.has(classKey) && !kept.includes(id),
      )
      .map(({ id }) => id),
  );
  return unseen.size === 0 ? withoutUnseen(doc) : { ...doc, unseen };
}

export function visibleShapes(doc: AnnotationDocument): Shape[] {
  return listShapes(doc).filter((shape) => !isShapeHidden(doc, shape));
}

export function addRun(doc: AnnotationDocument, run: ModelRun): AnnotationDocument {
  const runs = new Map(doc.runs);
  runs.set(run.id, run);
  return { ...doc, runs };
}

export function removeRun(doc: AnnotationDocument, id: RunId): AnnotationDocument {
  if (!doc.runs.has(id)) throw new UnknownEntryError("run", id);
  const runs = new Map(doc.runs);
  runs.delete(id);
  const promoted = new Map(doc.promoted);
  for (const key of doc.promoted.keys()) {
    if (key.startsWith(`${id}:`)) promoted.delete(key);
  }
  const dismissed = new Set([...doc.dismissed].filter((key) => !key.startsWith(`${id}:`)));
  return { ...doc, runs, promoted, dismissed };
}

export function promotedShape(
  doc: AnnotationDocument,
  runId: RunId,
  piece: number,
): Shape | undefined {
  const id = doc.promoted.get(pieceKey(runId, piece));
  return id === undefined ? undefined : doc.shapes.get(id);
}

export function openPieces(doc: AnnotationDocument, runId: RunId): number[] {
  const run = doc.runs.get(runId);
  if (!run) throw new UnknownEntryError("run", runId);
  const open: number[] = [];
  for (let piece = 0; piece < run.count; piece++) {
    const key = pieceKey(runId, piece);
    if (!doc.promoted.has(key) && !doc.dismissed.has(key)) open.push(piece);
  }
  return open;
}

export function moveShapes(
  doc: AnnotationDocument,
  ids: Iterable<ShapeId>,
  dx: number,
  dy: number,
): AnnotationDocument {
  const patches = new Map<ShapeId, ShapePatch>();
  for (const id of ids) {
    patches.set(id, { geometry: translateGeometry(requireShape(doc, id), dx, dy) });
  }
  return updateShapes(doc, patches);
}

function pieceShape(
  doc: AnnotationDocument,
  id: ShapeId,
  runId: RunId,
  piece: number,
  patch: PromotionPatch,
): Shape {
  const run = doc.runs.get(runId);
  if (!run) throw new UnknownEntryError("run", runId);
  if (!hasPiece(run, piece)) throw new UnknownEntryError("piece", piece);
  requireGroup(doc, patch.groupId ?? null);
  return buildShape(
    id,
    {
      kind: "polygon",
      points: pieceRing(run, piece).slice(),
      classKey: patch.classKey === undefined ? run.classKey : patch.classKey,
      groupId: patch.groupId ?? null,
      reviewState: patch.reviewState ?? "unreviewed",
    },
    {
      kind: "model",
      model: run.model,
      version: run.version,
      runId,
      piece,
      confidence: pieceConfidence(run, piece),
      edited: false,
    },
  );
}

export function promoteRunPieces(
  doc: AnnotationDocument,
  refs: readonly { readonly runId: RunId; readonly piece: number }[],
  patch: PromotionPatch = {},
): { readonly document: AnnotationDocument; readonly shapes: readonly Shape[] } {
  if (refs.length === 0) return { document: doc, shapes: [] };
  const promoted = new Map(doc.promoted);
  const shapes = refs.map(({ runId, piece }, index) => {
    const shape = pieceShape(doc, doc.nextShapeId + index, runId, piece, patch);
    promoted.set(pieceKey(runId, piece), shape.id);
    return shape;
  });
  return {
    document: {
      ...withShapes(doc, shapes),
      promoted,
      nextShapeId: doc.nextShapeId + shapes.length,
    },
    shapes,
  };
}

export function promoteRunPiece(
  doc: AnnotationDocument,
  runId: RunId,
  piece: number,
  patch: PromotionPatch = {},
): ShapeChange {
  const existing = promotedShape(doc, runId, piece);
  if (existing) return { document: doc, shape: existing };
  const promoted = promoteRunPieces(doc, [{ runId, piece }], patch);
  const [shape] = promoted.shapes;
  if (shape === undefined) throw new UnknownEntryError("piece", piece);
  return { document: promoted.document, shape };
}
