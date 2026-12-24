import { Trans, useLingui } from "@lingui/react/macro";
import type { ReviewObject } from "@parfocal/api-client";
import { Button } from "@parfocal/ui/components/button";
import type { FindingsCell } from "@parfocal/ui/components/findings-panel";
import { Keycap } from "@parfocal/ui/components/keycap";
import type { ProjectClass } from "@parfocal/ui/lib/decision-answers";
import { useBindings } from "../../keys/personal-keys.ts";
import type { Fired } from "../../keys/registry.ts";
import { useHotkeys } from "../../keys/use-hotkeys.ts";
import type { ClassPalette } from "../../shell/display-defaults.ts";
import { reviewTyper } from "../review/ai-wording.ts";
import { inLayer } from "../review/answer-keys.ts";
import { CellOutline, cropStyle } from "../review/cells-grid.tsx";
import { answeredType, typeColour } from "../review/current-type.ts";
import type { Answer } from "../review/review-state.ts";

const restActions = ["drest"];
const cellViewSize = 72;

export function useRestKey(onRest: () => void, enabled: boolean) {
  const bindings = useBindings(["review"], restActions, enabled);
  useHotkeys(bindings, (fired: Fired) => {
    if (fired.phase === "press" && !inLayer()) onRest();
  });
}

export function zoneTile(
  cell: ReviewObject,
  answer: Answer | undefined,
  classes: readonly ProjectClass[],
  palette: ClassPalette,
): FindingsCell {
  const type = answeredType(cell, classes, answer);
  const typeName = type.toLowerCase();
  const crop = cropStyle(cell.object, cellViewSize);
  return {
    id: cell.object,
    label: `${typeName} cell`,
    ...(answer ? { decision: answer.value } : {}),
    ...(type === cell.class_name
      ? {
          ai: {
            calls: [{ label: typeName, probability: cell.score }],
            typer: reviewTyper,
            wording: "words" as const,
          },
        }
      : {}),
    outline: <CellOutline object={cell.object} colour={typeColour(type, classes, palette)} />,
    crop: { position: crop.imagePosition, size: crop.imageSize },
    ...cropStyle(cell.object),
  };
}

type ZoneFootProps = {
  remaining: number;
  disabledReason: string | undefined;
  onNext: () => void;
  onRest: () => void;
};

export function ZoneFoot({ remaining, disabledReason, onNext, onRest }: ZoneFootProps) {
  const { t } = useLingui();
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button size="sm" disabled={remaining === 0} onClick={onNext}>
        <Trans>Next unsure cell</Trans> <Keycap keys="J" size="sm" />
      </Button>
      <Button
        size="sm"
        variant="primary"
        disabled={remaining === 0 || disabledReason !== undefined}
        title={disabledReason ?? t`Keeps the AI call on every open unsure cell in this zone`}
        onClick={onRest}
      >
        <Trans>Rest look right</Trans> <Keycap keys="⇧K" size="sm" />
      </Button>
    </div>
  );
}
