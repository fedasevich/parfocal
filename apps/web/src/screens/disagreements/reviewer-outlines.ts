import type { AdjudicationObject, QueueRow } from "@parfocal/api-client";
import { polygonToGeoJson } from "../../annotations/geojson.ts";
import { type Shaped, shapePartsOf } from "../../annotations/shape-parts.ts";
import { wholeOf } from "../../annotations/whole-shape.ts";

type Rgba = readonly [number, number, number, number];

export const settledShape = (settled: {
  readonly outline: readonly number[];
  readonly whole?: unknown;
}) => wholeOf(settled.whole) ?? polygonToGeoJson(Float32Array.from(settled.outline));

export type ReviewerOutline = {
  readonly id: string;
  readonly userId: string;
  readonly ring: readonly number[];
  readonly parts?: Pieces;
  readonly shape?: Shaped["parts"];
  readonly colour: Rgba;
  readonly hex: string;
};

const reviewerColours: readonly { colour: Rgba; hex: string }[] = [
  { colour: [0, 190, 255, 255], hex: "#00beff" },
  { colour: [255, 0, 200, 255], hex: "#ff00c8" },
  { colour: [255, 214, 0, 255], hex: "#ffd600" },
  { colour: [120, 255, 90, 255], hex: "#78ff5a" },
];

const white = { colour: [255, 255, 255, 255] as Rgba, hex: "#ffffff" };

export const settledHex = white.hex;

type Piece = { readonly ring: readonly number[]; readonly shape?: Shaped["parts"] };
type Pieces = readonly Piece[] | undefined;
type Drawn = Pick<ReviewerOutline, "id" | "ring" | "shape" | "parts" | "colour" | "hex">;
type Sent = {
  readonly outline: readonly number[];
  readonly whole?: unknown;
  readonly parts?: readonly (readonly number[])[];
  readonly whole_parts?: readonly unknown[];
};

const shapesOf = (sent: Sent) => ({
  ring: sent.outline,
  shape: shapePartsOf(sent.whole),
  parts: sent.parts?.map((ring, index) => ({
    ring,
    shape: shapePartsOf(sent.whole_parts?.[index]),
  })),
});

const apart = (drawn: Drawn): Drawn[] =>
  drawn.parts?.length
    ? drawn.parts.map((piece, index) => ({ ...drawn, id: `${drawn.id}:${index}`, ...piece }))
    : [drawn];

export function settledStageOutline(
  outlines: readonly Drawn[],
  object: string,
  settled: Sent | null | undefined,
): Drawn[] {
  const final =
    settled && settled.outline.length >= 6
      ? [{ id: `${object}:settled`, ...shapesOf(settled), ...white }]
      : [];
  return [...outlines, ...final].flatMap(apart);
}

export type LetterOutline = {
  readonly id: string;
  readonly letter: string;
  readonly ring: readonly number[];
  readonly parts?: Pieces;
  readonly shape?: Shaped["parts"];
  readonly colour: Rgba;
  readonly hex: string;
};

export function letterOutlines(object: AdjudicationObject | undefined): LetterOutline[] {
  if (object === undefined) return [];
  return [...(object.outlines ?? [])]
    .filter((entry) => entry.outline.length >= 6)
    .sort((a, b) => a.reviewer.localeCompare(b.reviewer))
    .map((entry, index) => ({
      id: `${object.object}:${entry.reviewer}`,
      letter: entry.reviewer,
      ...shapesOf(entry),
      ...(reviewerColours[index % reviewerColours.length] ?? white),
    }));
}

export function reviewerOutlines(
  row: Pick<QueueRow, "object" | "outlines" | "answers">,
): ReviewerOutline[] {
  const order = row.answers.map((answer) => answer.user_id);
  const rank = (userId: string) => {
    const at = order.indexOf(userId);
    return at === -1 ? order.length : at;
  };
  return [...(row.outlines ?? [])]
    .filter((entry) => entry.outline.length >= 6)
    .sort((a, b) => rank(a.user_id) - rank(b.user_id) || a.user_id.localeCompare(b.user_id))
    .map((entry, index) => {
      const paint = reviewerColours[index % reviewerColours.length] ?? white;
      return {
        id: `${row.object}:${entry.user_id}`,
        userId: entry.user_id,
        ...shapesOf(entry),
        ...paint,
      };
    });
}
