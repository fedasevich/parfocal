import {
  type AnnotationDocument,
  addShapes,
  type NewShape,
  removeShapes,
  type ShapePatch,
  updateShapes,
} from "./document.ts";
import type { LiveChange } from "./live-batch.ts";
import type { Remote } from "./save-queue.ts";
import { shapeOf } from "./saved-shapes.ts";
import { type ShapeId, singleRing } from "./shapes.ts";

type LiveAdd = Extract<LiveChange, { kind: "add" }>;

export function applyLiveChanges(
  document: AnnotationDocument,
  remotes: Map<ShapeId, Remote>,
  changes: readonly LiveChange[],
): AnnotationDocument {
  const shapeIds = new Map<string, ShapeId>();
  for (const [shapeId, remote] of remotes) {
    if (remote.id !== null) shapeIds.set(remote.id, shapeId);
  }
  const added: { readonly change: LiveAdd; readonly input: NewShape }[] = [];
  const edited = new Map<ShapeId, ShapePatch>();
  const removed = new Set<ShapeId>();
  for (const change of changes) {
    if (change.kind === "add") {
      const input = shapeOf(change.record);
      if (input !== null) added.push({ change, input });
      continue;
    }
    const shapeId = shapeIds.get(change.annotationId);
    if (shapeId === undefined || !document.shapes.has(shapeId)) continue;
    if (change.kind === "remove") {
      removed.add(shapeId);
      remotes.delete(shapeId);
      continue;
    }
    const input = shapeOf(change.record);
    const remote = remotes.get(shapeId);
    if (input === null || remote === undefined) continue;
    edited.set(shapeId, {
      kind: input.kind,
      geometry: {
        points: input.points,
        ringStarts: input.ringStarts ?? singleRing(input.points).ringStarts,
      },
      ...(input.classKey === undefined ? {} : { classKey: input.classKey }),
      ...(input.text === undefined ? {} : { text: input.text }),
    });
    remote.version = change.record.version;
  }
  const kept = removeShapes(updateShapes(document, edited), removed);
  if (added.length === 0) return kept;
  const { document: next, shapes } = addShapes(
    kept,
    added.map(({ input }) => input),
  );
  shapes.forEach((shape, index) => {
    const change = added[index]?.change;
    if (change === undefined) return;
    remotes.set(shape.id, {
      id: change.annotationId,
      version: change.record.version,
      code: change.record.code ?? null,
    });
  });
  return next;
}
