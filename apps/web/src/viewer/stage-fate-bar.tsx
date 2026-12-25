import { useLingui } from "@lingui/react/macro";
import type { ReviewObject } from "@parfocal/api-client";
import type { ReviewFate } from "./stage-review-fixes.ts";
import { StageShapeFateBar } from "./stage-shape-edit.tsx";

export function StageFateBar({
  object,
  fates,
  mergedAway,
  onUndo,
}: {
  object: string;
  fates: ReadonlyMap<string, ReviewFate>;
  mergedAway: readonly ReviewObject[];
  onUndo: (object: string) => void;
}) {
  const { t } = useLingui();
  const lineOf = (name: string, fate: ReviewFate) => {
    if (fate.kind === "merged") return t`${name} is merged into ${fate.into}.`;
    const parts = fate.parts.map((part) => part.object).join(", ");
    return t`${name} is split into ${parts}.`;
  };
  const own = fates.get(object);
  const mergedHere = mergedAway
    .filter((item) => item.merged_into === object)
    .flatMap((item) => {
      const fate = fates.get(item.object);
      return fate?.kind === "merged" ? [{ object: item.object, fate }] : [];
    });
  const [first] = mergedHere;
  if (own !== undefined) {
    return (
      <StageShapeFateBar
        object={object}
        line={lineOf(object, own)}
        undoLabel={own.kind === "split" ? t`Undo the split` : t`Undo the merge`}
        onUndo={() => onUndo(own.kind === "split" ? object : own.into)}
      />
    );
  }
  if (first === undefined) return null;
  return (
    <StageShapeFateBar
      object={object}
      line={mergedHere.map((item) => lineOf(item.object, item.fate)).join(" ")}
      undoLabel={t`Undo the merge`}
      onUndo={() => onUndo(first.fate.into)}
    />
  );
}
