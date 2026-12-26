import assert from "node:assert/strict";
import { test } from "node:test";
import type { ReviewEditVersion } from "@parfocal/api-client";
import { areaOfShape, byWhom, editRowsOf, editStepsOf } from "../src/screens/review/edit-steps.ts";

const square = (size: number) => ({
  type: "Polygon",
  coordinates: [
    [
      [0, 0],
      [size, 0],
      [size, size],
      [0, size],
      [0, 0],
    ],
  ],
});

const version = (given: Partial<ReviewEditVersion>): ReviewEditVersion => ({
  object: "T3",
  change: "edited",
  class_id: null,
  class_name: null,
  geometry: null,
  deleted: false,
  related: [],
  reviewer_id: "me",
  changed_at: null,
  ...given,
});

const at = (minute: number) => `2026-12-26T20:${String(minute).padStart(2, "0")}:00Z`;
const names = new Map([["stroma", "Stroma"]]);
const nameOf = (id: string) => names.get(id);
const ai = version({
  change: "ai-original",
  class_name: "Tumor",
  geometry: square(10),
  reviewer_id: null,
});
const rowsOf = (versions: ReviewEditVersion[]) => editRowsOf(editStepsOf(versions, nameOf));
const kinds = (versions: ReviewEditVersion[]) => rowsOf(versions).map((row) => row.kind);

test("eight outline changes within minutes are one row over the AI original", () => {
  const edits = Array.from({ length: 8 }, (_, index) =>
    version({ geometry: square(11 + index), changed_at: at(50 + index) }),
  );
  const [newest, oldest, ...rest] = rowsOf([ai, ...edits]);
  assert.deepEqual(rest, []);
  assert.equal(newest?.kind, "outline");
  assert.equal(newest?.steps.length, 8);
  assert.equal(newest?.steps[0]?.version.changed_at, at(57));
  assert.equal(areaOfShape(newest?.first.shapeBefore ?? null), 100);
  assert.equal(areaOfShape(newest?.last.shapeAfter ?? null), 18 * 18);
  assert.equal(oldest?.kind, "ai-original");
});

test("a long pause, another person and another kind each start a new row", () => {
  const outline = (size: number, minute: number, who = "me") =>
    version({ geometry: square(size), changed_at: at(minute), reviewer_id: who });
  assert.equal(rowsOf([ai, outline(11, 1), outline(12, 7)]).length, 3);
  assert.equal(rowsOf([ai, outline(11, 1), outline(12, 2, "other")]).length, 3);
  const retyped = version({ geometry: square(11), class_id: "stroma", changed_at: at(2) });
  assert.deepEqual(kinds([ai, outline(11, 1), retyped]), ["class", "outline", "ai-original"]);
});

test("a step names the type and the shape before and after", () => {
  const [step] = editStepsOf(
    [ai, version({ class_id: "stroma", changed_at: at(1) })],
    nameOf,
  ).slice(1);
  assert.equal(step?.kind, "class");
  assert.equal(step?.classBefore, "Tumor");
  assert.equal(step?.classAfter, "Stroma");
});

test("deleting, saving the same again and going back are told apart", () => {
  const shape = square(12);
  assert.deepEqual(
    kinds([
      ai,
      version({ geometry: shape, changed_at: at(1) }),
      version({ geometry: shape, changed_at: at(2) }),
      version({ geometry: shape, deleted: true, changed_at: at(3) }),
      version({ change: "cleared", changed_at: at(4) }),
    ]),
    ["cleared", "deleted", "unchanged", "outline", "ai-original"],
  );
});

test("a hidden AI answer is never read as a type before", () => {
  const hidden = { ...ai, class_name: null };
  const [, step] = editStepsOf(
    [hidden, version({ class_id: "stroma", changed_at: at(1) })],
    nameOf,
  );
  assert.equal(step?.kind, "class");
  assert.equal(step?.classBefore, null);
});

test("a hole and a second part count in the area", () => {
  const [outer = []] = square(10).coordinates;
  const [hole = []] = square(2).coordinates;
  assert.equal(areaOfShape({ type: "Polygon", coordinates: [outer, hole] }), 96);
  assert.equal(areaOfShape({ type: "MultiPolygon", coordinates: [[outer], [hole]] }), 104);
  assert.equal(areaOfShape(null), null);
});

test("another reviewer is named only when the task is not blinded", () => {
  assert.equal(byWhom("me", "me", true), "you");
  assert.equal(byWhom("other", "me", true), "hidden");
  assert.equal(byWhom("other", "me", false), "named");
  assert.equal(byWhom(null, "me", false), null);
});
