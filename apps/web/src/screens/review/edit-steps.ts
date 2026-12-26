import type { ReviewEditVersion } from "@parfocal/api-client";

export type EditStepKind =
  | "ai-original"
  | "outline"
  | "class"
  | "reshapedRetyped"
  | "unchanged"
  | "deleted"
  | "undeleted"
  | "cleared"
  | "restored"
  | "split"
  | "part"
  | "merged"
  | "merged-into";

export type EditShape = ReviewEditVersion["geometry"];

export type EditStep = {
  readonly key: string;
  readonly version: ReviewEditVersion;
  readonly kind: EditStepKind;
  readonly classBefore: string | null;
  readonly classAfter: string | null;
  readonly shapeBefore: EditShape;
  readonly shapeAfter: EditShape;
};

export type EditRow = {
  readonly key: string;
  readonly kind: EditStepKind;
  readonly steps: readonly EditStep[];
  readonly first: EditStep;
  readonly last: EditStep;
};

const groupGapMs = 5 * 60_000;

const groupable: ReadonlySet<EditStepKind> = new Set([
  "outline",
  "class",
  "reshapedRetyped",
  "unchanged",
]);

const sameShape = (left: EditShape, right: EditShape) =>
  JSON.stringify(left?.["coordinates"] ?? null) === JSON.stringify(right?.["coordinates"] ?? null);

function kindOf(
  version: ReviewEditVersion,
  wasDeleted: boolean,
  retyped: boolean,
  reshaped: boolean,
): EditStepKind {
  if (version.change !== "edited") return version.change;
  if (version.deleted !== wasDeleted) return version.deleted ? "deleted" : "undeleted";
  if (reshaped) return retyped ? "reshapedRetyped" : "outline";
  return retyped ? "class" : "unchanged";
}

export function editStepsOf(
  versions: readonly ReviewEditVersion[],
  classNameOf: (id: string) => string | undefined,
): EditStep[] {
  const original = versions.find((version) => version.change === "ai-original");
  const aiClass = original?.class_name ?? null;
  const aiShape = original?.geometry ?? null;
  let shape: EditShape = null;
  let className: string | null = null;
  let classId: string | null = null;
  let deleted = false;
  return versions.map((version, index) => {
    const named =
      version.class_name ??
      (version.class_id === null ? null : (classNameOf(version.class_id) ?? null));
    const classAfter = named ?? aiClass;
    const shapeAfter =
      version.geometry ??
      (version.change === "merged-into" || version.change === "split" ? shape : aiShape);
    const retyped =
      version.class_id !== classId && (classAfter !== className || classAfter === null);
    const step: EditStep = {
      key: `${version.object}:${version.change}:${version.changed_at ?? "ai"}:${index}`,
      version,
      kind: kindOf(version, deleted, retyped, !sameShape(shape, shapeAfter)),
      classBefore: className,
      classAfter,
      shapeBefore: shape,
      shapeAfter,
    };
    shape = shapeAfter;
    className = classAfter;
    classId = version.class_id;
    deleted = version.deleted;
    return step;
  });
}

const timeOf = (step: EditStep) =>
  step.version.changed_at === null ? Number.NaN : Date.parse(step.version.changed_at);

const joins = (earlier: EditStep, later: EditStep) =>
  groupable.has(later.kind) &&
  earlier.kind === later.kind &&
  earlier.version.object === later.version.object &&
  earlier.version.reviewer_id === later.version.reviewer_id &&
  Math.abs(timeOf(later) - timeOf(earlier)) <= groupGapMs;

export function editRowsOf(steps: readonly EditStep[]): EditRow[] {
  const rows: EditStep[][] = [];
  for (const step of steps) {
    const open = rows.at(-1);
    const before = open?.at(-1);
    if (open !== undefined && before !== undefined && joins(before, step)) open.push(step);
    else rows.push([step]);
  }
  return rows
    .flatMap((group) => {
      const [first] = group;
      const last = group.at(-1);
      if (first === undefined || last === undefined) return [];
      return [{ key: first.key, kind: first.kind, steps: [...group].reverse(), first, last }];
    })
    .reverse();
}

type Ring = readonly (readonly [number, number])[];

export function ringsOfShape(shape: EditShape): Ring[][] {
  const coordinates = shape?.["coordinates"];
  if (!Array.isArray(coordinates)) return [];
  if (shape?.["type"] === "Polygon") return [coordinates as Ring[]];
  return shape?.["type"] === "MultiPolygon" ? (coordinates as Ring[][]) : [];
}

const ringArea = (ring: Ring) => {
  let sum = 0;
  ring.forEach(([x, y], index) => {
    const [nextX, nextY] = ring[(index + 1) % ring.length] ?? [x, y];
    sum += x * nextY - nextX * y;
  });
  return Math.abs(sum) / 2;
};

export const areaOfShape = (shape: EditShape): number | null => {
  const parts = ringsOfShape(shape);
  if (parts.length === 0) return null;
  return parts.reduce(
    (sum, [outer, ...holes]) =>
      sum +
      (outer === undefined ? 0 : ringArea(outer)) -
      holes.reduce((inside, hole) => inside + ringArea(hole), 0),
    0,
  );
};

export const byWhom = (
  reviewerId: string | null,
  meId: string | undefined,
  blinded: boolean,
): "you" | "named" | "hidden" | null => {
  if (reviewerId === null) return null;
  if (reviewerId === meId) return "you";
  return blinded ? "hidden" : "named";
};
