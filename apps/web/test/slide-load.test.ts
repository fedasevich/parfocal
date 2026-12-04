import assert from "node:assert/strict";
import { test } from "node:test";
import type {
  FolderDetail,
  ProjectSlide,
  ResultSet,
  ReviewDecision,
  ReviewTaskDetail,
  SlideRow,
} from "@parfocal/api-client";
import { shapeSlideLoad } from "../src/viewer/slide-load.ts";

const slideOf = (id: string): SlideRow =>
  ({
    id,
    label: `A-${id}`,
    result_sets: [],
    reviews: [],
  }) as unknown as SlideRow;

const placedOf = (id: string, folderId: string | null): Pick<ProjectSlide, "id" | "folder"> => ({
  id,
  folder: folderId ? { id: folderId, name: "S26-04812" } : null,
});

const folderDetail = {
  id: "f-1",
  project_id: "p-1",
  name: "S26-04812",
  slides: [{ id: "s-1" }, { id: "s-2" }],
} as unknown as FolderDetail;

const task = { id: "t-1", code: "RT-14", name: "Round 2" } as ReviewTaskDetail;
const decision = { object: "T5", answer: "agree" } as ReviewDecision;
const resultSet = { id: "r-1", slide_id: "s-1" } as ResultSet;

const project = { id: "p-1", code: "P07", name: "CAMELYON" };

const base = {
  slideId: "s-1",
  slides: [slideOf("s-1"), slideOf("s-2"), slideOf("s-3")],
  projectSlides: [placedOf("s-1", "f-1"), placedOf("s-2", "f-1"), placedOf("s-3", null)],
  folderDetail,
  resultSets: [resultSet],
  task,
  decisions: [decision],
};

test("the folder lists the slides it holds and the slide, result sets and task come along", () => {
  const load = shapeSlideLoad({ ...base, project });
  assert.deepEqual(load.folder, { id: "f-1", name: "S26-04812", slideIds: ["s-1", "s-2"] });
  assert.deepEqual(load.slide, { id: "s-1", label: "A-s-1", highPowerUnreadable: false });
  assert.equal(load.resultSets.length, 1);
  assert.equal(load.task?.code, "RT-14");
  assert.equal(load.decisions.length, 1);
});

test("the slide carries the flag that it cannot be read at high power", () => {
  const flagged = { ...slideOf("s-1"), high_power_unreadable: true } as SlideRow;
  const load = shapeSlideLoad({ ...base, slides: [flagged], project });
  assert.equal(load.slide?.highPowerUnreadable, true);
});

test("a slide outside any folder has no folder", () => {
  const load = shapeSlideLoad({ ...base, slideId: "s-3", project });
  assert.equal(load.folder, null);
});

test("before the folder detail arrives the folder falls back to the project's slide list", () => {
  const load = shapeSlideLoad({ ...base, folderDetail: undefined, project });
  assert.deepEqual(load.folder?.slideIds, ["s-1", "s-2"]);
});

test("without a task there are no decisions", () => {
  const load = shapeSlideLoad({ ...base, task: undefined, project });
  assert.equal(load.task, null);
  assert.deepEqual(load.decisions, []);
});

test("a slide the project does not list loads without a slide or folder", () => {
  const load = shapeSlideLoad({ ...base, slideId: "gone", project });
  assert.equal(load.slide, null);
  assert.equal(load.folder, null);
});
