import { t } from "@lingui/core/macro";
import { geometryOf, type Ring, ringOf } from "../annotations/ai-edit.ts";
import { ConflictPreview, conflictId } from "../annotations/conflict-preview.tsx";
import type { SaveConflict } from "../annotations/use-saved-annotations.ts";
import type { ReviewEditConflict } from "./review-edit-saves.ts";
import type { ShownConflict } from "./stage-notices.tsx";
import { useReviewEditConflicts } from "./stage-review-fixes.ts";

const shapeOf = (geometry: unknown, original: Ring) => {
  const ring = ringOf(geometry);
  return geometryOf(ring.length > 0 ? ring : original);
};

function mineOf({ work, original }: ReviewEditConflict) {
  if (work.kind === "put") return work.fix.deleted ? null : shapeOf(work.fix.geometry, original);
  if (work.kind === "split") return shapeOf(null, work.outline);
  return shapeOf(work.kind === "merge" ? work.outline : null, original);
}

export function drawnConflictOf(conflict: ReviewEditConflict): SaveConflict {
  const { object, edit, versions } = conflict.theirs;
  const mine = mineOf(conflict);
  const version = Object.values(versions).reduce((sum, count) => sum + count, 0);
  return {
    remote: { id: object, version },
    action: "update",
    theirs: {
      version,
      deleted: edit?.deleted ?? false,
      geometry: shapeOf(edit?.geometry, conflict.original),
      classId: edit?.class_id ?? null,
      changedBy: null,
    },
    mine: mine === null ? null : { kind: "region", geometry: mine },
  };
}

function titleOf({ theirs, mine }: SaveConflict, object: string): string {
  if (theirs.deleted) return t`You deleted ${object} in another tab and changed it here`;
  return mine === null
    ? t`You changed ${object} in another tab and deleted it here`
    : t`You changed ${object} in another tab and here`;
}

export function useReviewConflicts(
  taskId: string | null | undefined,
  slideId: string,
): readonly ShownConflict[] {
  const { conflicts, resolve } = useReviewEditConflicts(taskId, slideId);
  return conflicts.map((conflict) => {
    const drawn = drawnConflictOf(conflict);
    return {
      id: conflictId(drawn),
      title: titleOf(drawn, conflict.theirs.object),
      preview: (
        <ConflictPreview
          conflict={drawn}
          label={t`Your outline from this tab, solid blue, over the one from the other tab, dashed orange`}
        />
      ),
      outlines: { mine: drawn.mine !== null, theirs: !drawn.theirs.deleted },
      onKeepMine: () => resolve(conflict, "mine"),
      onKeepTheirs: () => resolve(conflict, "theirs"),
    };
  });
}
