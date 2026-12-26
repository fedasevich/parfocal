import assert from "node:assert/strict";
import { test } from "node:test";
import { createLiveModel, freshLiveState, withTaken } from "../src/screens/upload/live-model.ts";
import { type DroppedItem, kindOf, pairResult, readDropped, sortDrop } from "../src/upload/drop.ts";
import { dropStore } from "../src/upload/drop-store.ts";

const at = (path: string, size = 10) => ({ path, size });

const folder = [
  at("P07-upload/Liver/A1_HE.svs"),
  at("P07-upload/Liver/A1_HE.geojson"),
  at("P07-upload/Liver/A2_HE.svs"),
  at("P07-upload/Liver/A2_HE/cells.csv"),
  at("P07-upload/tumor_031.tif"),
  at("P07-upload/results/tumor_031_prob.png"),
  at("P07-upload/notes.txt"),
];

test("files are told apart by extension", () => {
  assert.equal(kindOf("a/B.SVS"), "slide");
  assert.equal(kindOf("a/b.geojson"), "result");
  assert.equal(kindOf("a/b.txt"), "other");
  assert.equal(kindOf("noextension"), "other");
});

test("a zipped MIRAX folder or DICOM set is a slide", () => {
  assert.equal(kindOf("a/CMU-1-Saved-1_16.zip"), "slide");
  assert.equal(kindOf("a/CMU-1-JP2K-33005-v2.ZIP"), "slide");
});

test("a mask is a result, even as a TIFF, and a slide named like one stays a slide", () => {
  assert.equal(kindOf("a/A1_HE_mask.png"), "result");
  assert.equal(kindOf("a/A1_HE_mask.tif"), "result");
  assert.equal(kindOf("a/A1_HE-instances.TIFF"), "result");
  assert.equal(kindOf("a/A1_HE.tiff"), "slide");
  assert.equal(kindOf("a/masked_A1.tiff"), "slide");
});

test("a folder below the dropped folder is a folder and slides beside it go to the project", () => {
  const sorted = sortDrop(folder);
  assert.equal(sorted.slides.length, 3);
  assert.deepEqual(sorted.folderOf, ["Liver", "Liver", null]);
  assert.equal(sorted.results.length, 3);
  assert.deepEqual(
    sorted.others.map((item) => item.path),
    ["P07-upload/notes.txt"],
  );
});

test("a single folder of slides is one folder", () => {
  const sorted = sortDrop([at("Kidney/a.svs"), at("Kidney/b.svs")]);
  assert.deepEqual(sorted.folderOf, ["Kidney", "Kidney"]);
});

test("nested folders name the nearest folder and files outside any folder have none", () => {
  const sorted = sortDrop([
    at("drop/Liver/2026/a.svs"),
    at("drop/Liver/b.svs"),
    at("drop/c.svs"),
    at("drop/results/c.geojson"),
  ]);
  assert.deepEqual(sorted.folderOf, ["2026", "Liver", null]);
  assert.deepEqual(sortDrop([at("a.svs"), at("b.svs")]).folderOf, [null, null]);
});

test("the marker for the project and long names never make a folder", () => {
  const sorted = sortDrop([
    at("drop/~/a.svs"),
    at(`drop/${"x".repeat(101)}/b.svs`),
    at("drop/c.svs"),
  ]);
  assert.deepEqual(sorted.folderOf, [null, null, null]);
});

test("a result pairs beside its slide, in a folder named like the slide, or by name only", () => {
  const slides = sortDrop(folder).slides;
  assert.deepEqual(pairResult(at("P07-upload/Liver/A1_HE.geojson"), slides, "auto"), {
    slide: 0,
    how: "Same folder, same name",
  });
  assert.deepEqual(pairResult(at("P07-upload/Liver/A2_HE/cells.csv"), slides, "auto"), {
    slide: 1,
    how: "In a folder named like the slide",
  });
  assert.deepEqual(pairResult(at("P07-upload/results/tumor_031_prob.png"), slides, "auto"), {
    slide: 2,
    how: "Same name, other folder",
  });
  assert.equal(pairResult(at("P07-upload/results/other.png"), slides, "auto").slide, null);
  assert.equal(pairResult(at("P07-upload/Liver/A2_HE/cells.csv"), slides, "name").slide, null);
  assert.equal(pairResult(at("P07-upload/Liver/A1_HE.geojson"), slides, "id").slide, null);
});

test("the longest slide name wins and a longer word does not match", () => {
  const slides = [at("A1.svs"), at("A1_HE.svs"), at("A10.svs")];
  assert.equal(pairResult(at("A1_HE_cells.csv"), slides, "auto").slide, 1);
  assert.equal(pairResult(at("A10.csv"), slides, "auto").slide, 2);
  assert.equal(pairResult(at("A11.csv"), slides, "auto").slide, null);
});

test("the live model groups by folder, lists results under slides and counts what uploads", () => {
  const model = createLiveModel(folder, freshLiveState());
  assert.deepEqual(
    model.groups.map((group) => group.name),
    ["Liver", null],
  );
  assert.equal(model.resultsOf(0).length, 1);
  assert.equal(model.unplaced.length, 0);
  assert.equal(model.fileCount, 6);
  assert.equal(model.folderCount, 1);
  assert.equal(model.projectCount, 1);
});

test("a result with no slide waits, a pick places it, leaving it out removes it from the upload", () => {
  const files = [...folder, at("P07-upload/results/mystery.png")];
  const waiting = createLiveModel(files, freshLiveState());
  assert.deepEqual(
    waiting.unplaced.map((result) => result.item.path),
    ["P07-upload/results/mystery.png"],
  );
  assert.equal(waiting.problems, 1);
  const placed = createLiveModel(files, {
    ...freshLiveState(),
    placed: { "P07-upload/results/mystery.png": "P07-upload/tumor_031.tif" },
  });
  assert.equal(placed.unplaced.length, 0);
  assert.equal(placed.resultsOf(2).length, 2);
  assert.equal(placed.results.at(-1)?.how, "Picked by you");
  const left = createLiveModel(files, {
    ...freshLiveState(),
    left: { "P07-upload/results/mystery.png": true },
  });
  assert.equal(left.unplaced.length, 0);
  assert.equal(left.leftOut.length, 1);
  assert.equal(left.uploadResults.length, 3);
});

test("removing a slide sends its results back to Not matched yet", () => {
  const model = createLiveModel(folder, {
    ...freshLiveState(),
    removed: { "P07-upload/Liver/A1_HE.svs": true },
  });
  assert.equal(model.slides.length, 2);
  assert.equal(model.unplaced.length, 1);
});

test("an empty file is a problem and does not upload", () => {
  const model = createLiveModel([at("a.svs", 0), at("b.svs")], freshLiveState());
  assert.equal(model.empty.length, 1);
  assert.equal(model.uploadSlides.length, 1);
  assert.equal(model.problems, 1);
});

test("keeping all slides in the project drops the folder groups", () => {
  const model = createLiveModel(folder, { ...freshLiveState(), folders: "none" });
  assert.deepEqual(
    model.groups.map((group) => group.name),
    [null],
  );
});

type FakeEntry = {
  isFile: boolean;
  isDirectory: boolean;
  name: string;
  file?: (done: (file: File) => void) => void;
  createReader?: () => { readEntries: (done: (entries: FakeEntry[]) => void) => void };
};

const fileEntry = (name: string, text: string): FakeEntry => ({
  isFile: true,
  isDirectory: false,
  name,
  file: (done) => done(new File([text], name)),
});

const dirEntry = (name: string, children: FakeEntry[]): FakeEntry => ({
  isFile: false,
  isDirectory: true,
  name,
  createReader: () => {
    let given = false;
    return {
      readEntries: (done) => {
        done(given ? [] : children);
        given = true;
      },
    };
  },
});

test("a dropped folder is read through all its levels", async () => {
  const tree = dirEntry("batch", [
    fileEntry("a.svs", "1234"),
    dirEntry("a", [fileEntry("cells.csv", "x")]),
  ]);
  const transfer = {
    items: [{ kind: "file", webkitGetAsEntry: () => tree, getAsFile: () => null }],
    files: [],
  } as unknown as DataTransfer;
  const items = await readDropped(transfer);
  assert.deepEqual(
    items.map((item) => [item.path, item.size]),
    [
      ["batch/a.svs", 4],
      ["batch/a/cells.csv", 1],
    ],
  );
});

test("an MRXS slide with no data folder waits, adding the folder or leaving it out clears it", () => {
  const files = [at("B/scan.mrxs"), at("B/other.svs"), at("B/scan.csv")];
  const waiting = createLiveModel(files, freshLiveState());
  assert.deepEqual(
    waiting.mrxsWaiting.map((slide) => slide.path),
    ["B/scan.mrxs"],
  );
  assert.equal(waiting.problems, 1);
  assert.deepEqual(
    waiting.uploadSlides.map((slide) => slide.path),
    ["B/other.svs"],
  );
  assert.equal(waiting.uploadResults.length, 0);
  const folderAdded = createLiveModel(
    [...files, at("B/scan/Data0000.dat"), at("B/scan/Slidedat.ini")],
    freshLiveState(),
  );
  assert.equal(folderAdded.mrxsWaiting.length, 0);
  assert.equal(folderAdded.problems, 0);
  assert.equal(folderAdded.uploadSlides.length, 2);
  assert.equal(folderAdded.uploadResults.length, 1);
  const left = createLiveModel(files, { ...freshLiveState(), left: { "B/scan.mrxs": true } });
  assert.equal(left.mrxsWaiting.length, 0);
  assert.equal(left.mrxsLeftOut.length, 1);
  assert.equal(left.problems, 0);
  assert.equal(left.uploadSlides.length, 1);
});

test("a slide with nothing in it cannot be read and waits until it is removed", () => {
  const files = [at("B/ok.svs"), { path: "B/bad.svs", size: 0 }];
  const model = createLiveModel(files, freshLiveState());
  assert.equal(model.problems, 1);
  assert.equal(model.uploadSlides.length, 1);
  const removed = createLiveModel(files, { ...freshLiveState(), removed: { "B/bad.svs": true } });
  assert.equal(removed.problems, 0);
});

test("a file taken out and chosen again is back in the upload", () => {
  const removed = { "a.svs": true, "b.svs": true } as const;
  const state = withTaken({ ...freshLiveState(), removed }, ["a.svs"]);
  assert.deepEqual(state.removed, { "b.svs": true });
});

test("a whole copy of an empty file takes its place", () => {
  const item = (path: string, size: number) => ({ path, size }) as DroppedItem;
  dropStore.add("p", [item("a.svs", 0), item("b.svs", 5)]);
  dropStore.add("p", [item("a.svs", 9), item("b.svs", 7)]);
  assert.deepEqual(
    dropStore.get().items.map(({ path, size }) => `${path}:${size}`),
    ["b.svs:5", "a.svs:9", "b.svs:7"],
  );
  dropStore.clear();
});
