import type { ReviewObject } from "@parfocal/api-client";
import type { HoverCall, HoverCell } from "@parfocal/ui/components/cell-hover-card";
import type { ProjectClass } from "@parfocal/ui/lib/decision-answers";
import { isPlaced } from "../annotations/shape-parts.ts";
import { confidenceChip, type ReviewConfidence } from "../screens/review/ai-wording.ts";
import { currentType, type Retype, typeColour } from "../screens/review/current-type.ts";
import type { ClassPalette } from "../shell/display-defaults.ts";
import type { ClassPaint } from "./class-paint.ts";
import { ringOfFix } from "./ring-of-fix.ts";
import { objectAtPoint } from "./stage-click-pick.ts";
import type { ReviewFate, ReviewFix } from "./stage-review-fixes.ts";

export function hoverAnswer(
  object: ReviewObject,
  confidence: ReviewConfidence,
  colourOf: (name: string) => string,
): Pick<HoverCell, "certainty" | "calls"> {
  const certainty = object.drawn ? null : confidenceChip(object, confidence);
  if (certainty?.form !== "number") return { certainty };
  const calls = (object.probabilities ?? [])
    .map(({ class_name, probability }) => ({
      name: class_name,
      probability,
      colour: colourOf(class_name),
    }))
    .sort((a, b) => b.probability - a.probability);
  return { certainty, calls };
}

export function hoverCellOf(
  object: ReviewObject,
  look: {
    readonly hidden: boolean;
    readonly confidence: ReviewConfidence;
    readonly classes: readonly ProjectClass[];
    readonly palette: ClassPalette;
    readonly decision: Retype | undefined;
    readonly fix: ReviewFix | undefined;
  },
): HoverCell {
  if (look.hidden) return { id: object.object, type: null, aiType: null, certainty: null };
  const colourOf = (name: string) => typeColour(name, look.classes, look.palette);
  const named = (name: string) => (name === "" ? null : { name, colour: colourOf(name) });
  const type = currentType(object, look.classes, look.decision, look.fix);
  return {
    id: object.object,
    type: named(type),
    aiType: type === object.class_name ? null : named(object.class_name),
    ...hoverAnswer(object, look.confidence, colourOf),
  };
}

type Placed = {
  readonly object: ReviewObject;
  readonly ring: readonly number[];
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
};

export function placedCells(
  objects: readonly ReviewObject[],
  fixed: ReadonlyMap<string, ReviewFix>,
  fates: ReadonlyMap<string, ReviewFate>,
): Placed[] {
  return objects.flatMap((object) => {
    const fix = fixed.get(object.object);
    if (object.kind !== "cell" || fix?.deleted || fates.has(object.object)) return [];
    const ring = ringOfFix(fix) ?? object.outline ?? [];
    if (!isPlaced("cell", ring)) return [];
    const xs = ring.filter((_, index) => index % 2 === 0);
    const ys = ring.filter((_, index) => index % 2 === 1);
    return [
      {
        object,
        ring,
        left: Math.min(...xs),
        right: Math.max(...xs),
        top: Math.min(...ys),
        bottom: Math.max(...ys),
      },
    ];
  });
}

export function placedCellAt(
  cells: readonly Placed[],
  at: { readonly x: number; readonly y: number },
  reach: number,
): Placed | null {
  const nearby = cells.filter(
    (cell) =>
      at.x >= cell.left - reach &&
      at.x <= cell.right + reach &&
      at.y >= cell.top - reach &&
      at.y <= cell.bottom + reach,
  );
  const picked = objectAtPoint(
    nearby.map(({ object, ring }) => ({ ...object, outline: [...ring] })),
    at,
    reach,
  );
  return nearby.find((cell) => cell.object.object === picked) ?? null;
}

export type SetHoverLook = { readonly hidden: boolean; readonly confidence: ReviewConfidence };

export type FoundCell = {
  readonly number: number;
  readonly classIndex: number;
  readonly aiClassIndex: number;
  readonly score: number;
  readonly shares: ArrayLike<number> | null;
};

export function setHoverCell(
  cell: FoundCell,
  paints: readonly (ClassPaint | undefined)[],
  look: SetHoverLook,
): HoverCell {
  const id = `C${cell.number}`;
  if (look.hidden) return { id, type: null, aiType: null, certainty: null };
  const named = (index: number) => {
    const paint = paints[index];
    return paint === undefined ? null : { name: paint.name, colour: paint.hex };
  };
  const ai = named(cell.aiClassIndex);
  const type = named(cell.classIndex);
  const top = cell.shares?.[cell.aiClassIndex] ?? cell.score;
  const certainty =
    ai === null ? null : confidenceChip({ class_name: ai.name, score: top }, look.confidence);
  const calls: HoverCall[] = Array.from(cell.shares ?? [], (probability, index) => ({
    index,
    probability,
  }))
    .flatMap(({ index, probability }) => {
      const name = named(index);
      return name === null ? [] : [{ ...name, probability }];
    })
    .sort((a, b) => b.probability - a.probability);
  return {
    id,
    type,
    aiType: cell.classIndex === cell.aiClassIndex ? null : ai,
    certainty,
    ...(certainty?.form === "number" ? { calls } : {}),
  };
}
