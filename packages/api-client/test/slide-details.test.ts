import assert from "node:assert/strict";
import { after, afterEach, before, test } from "node:test";
import { setupServer } from "msw/node";
import { fakeApiHandlers, resetSlideEdits, scenario } from "../src/fake/index.ts";
import type { FolderDeleted, FolderDetail, ProjectSlide, SlideDetail } from "../src/index.ts";
import {
  ApiError,
  changeSlideDetails,
  deleteFolder,
  getFolder,
  getProjectOverview,
  listFolders,
  listProjectSlides,
  renameFolder,
  reorderFolderSlides,
} from "../src/index.ts";

const server = setupServer(...fakeApiHandlers("all"));
let patchedFetch: typeof fetch;

before(() => {
  server.listen({ onUnhandledFrame: "error" });
  patchedFetch = globalThis.fetch;
  globalThis.fetch = (input, init) =>
    patchedFetch(new URL(input instanceof Request ? input.url : input, "http://app.test"), init);
});

afterEach(resetSlideEdits);

after(() => {
  globalThis.fetch = patchedFetch;
  server.close();
});

const projectId = scenario.projectByCode("P07").id;
const folderId = scenario.folders.find((item) => item.label === "S26-04812")?.id ?? "";
const a1 = scenario.slideOf("P07", "S26-04812", "A1");
const a3 = scenario.slideOf("P07", "S26-04812", "A3");

const labels = async () =>
  ((await getFolder(projectId, folderId)).data as FolderDetail).slides.map((slide) => slide.label);

test("the fake API changes a slide's stain and label and keeps the rest", async () => {
  const changed = (await changeSlideDetails(a1.id, { stain: "PAS", label: "A1-2" }))
    .data as SlideDetail;
  assert.deepEqual([changed.label, changed.stain], ["A1-2", "PAS"]);
  assert.deepEqual(await labels(), ["A1-2", "A2", "A3"]);
});

test("the fake API refuses a label another slide of the folder has", async () => {
  await assert.rejects(changeSlideDetails(a1.id, { label: "A2" }), (error: unknown) => {
    assert.ok(error instanceof ApiError);
    assert.equal(error.status, 409);
    return true;
  });
});

test("the fake API reorders a folder and puts unlisted slides after the listed ones", async () => {
  const reordered = (await reorderFolderSlides(projectId, folderId, { slide_ids: [a3.id] }))
    .data as FolderDetail;
  assert.deepEqual(
    reordered.slides.map((slide) => slide.label),
    ["A3", "A1", "A2"],
  );
  assert.deepEqual(await labels(), ["A3", "A1", "A2"]);
  await assert.rejects(reorderFolderSlides(projectId, folderId, { slide_ids: [a3.id, a3.id] }));
});

test("the fake API renames and deletes a folder, resolves label clashes and guards signed-off folders", async () => {
  const freeFolder = scenario.folders.find((item) => item.label === "S26-04751");
  const clashFolder = scenario.folders.find((item) => item.label === "S26-04740");
  assert.ok(freeFolder && clashFolder);

  await assert.rejects(renameFolder(projectId, freeFolder.id, { name: "S26-04812" }), (error) => {
    assert.ok(error instanceof ApiError);
    assert.equal(error.status, 409);
    assert.equal(error.problem?.code, "folder-name-taken");
    return true;
  });

  await assert.rejects(renameFolder(projectId, folderId, { name: "Blocked" }), (error) => {
    assert.ok(error instanceof ApiError);
    assert.equal(error.status, 409);
    assert.equal(error.problem?.code, "task-signed-off");
    return true;
  });

  await assert.rejects(deleteFolder(projectId, folderId), (error) => {
    assert.ok(error instanceof ApiError);
    assert.equal(error.status, 409);
    assert.equal(error.problem?.code, "task-signed-off");
    return true;
  });

  const renamed = (await renameFolder(projectId, freeFolder.id, { name: "Batch 9" }))
    .data as FolderDetail;
  assert.equal(renamed.name, "Batch 9");

  const deletedFirst = (await deleteFolder(projectId, freeFolder.id)).data as FolderDeleted;
  assert.deepEqual(deletedFirst, { id: freeFolder.id, slides_moved: 1 });
  const listedIds = ((await listFolders(projectId)).data as { id: string }[]).map((row) => row.id);
  assert.equal(listedIds.includes(freeFolder.id), false);

  const deletedClash = (await deleteFolder(projectId, clashFolder.id)).data as FolderDeleted;
  assert.deepEqual(deletedClash, { id: clashFolder.id, slides_moved: 1 });

  const looseLabels = ((await listProjectSlides(projectId)).data as ProjectSlide[])
    .filter((slide) => slide.folder === null)
    .map((slide) => slide.label);
  assert.ok(looseLabels.includes("A1"));
  assert.ok(looseLabels.includes("A1 (2)"));
});

test("the fake API edits a loose slide's label and stain and refuses a loose label clash", async () => {
  const loose = scenario.slides.find(
    (slide) => slide.project === "P07" && slide.folderName === null && slide.label === "tumor_031",
  );
  assert.ok(loose);

  await assert.rejects(changeSlideDetails(loose.id, { label: "tumor_044" }), (error) => {
    assert.ok(error instanceof ApiError);
    assert.equal(error.status, 409);
    return true;
  });

  const changed = (await changeSlideDetails(loose.id, { label: "tumor_031-b", stain: "PAS" }))
    .data as SlideDetail;
  assert.deepEqual([changed.label, changed.stain], ["tumor_031-b", "PAS"]);
  const overview = (await getProjectOverview(projectId)).data as {
    slide_files: { slide_id: string; stain: string }[];
  };
  assert.equal(overview.slide_files.find((item) => item.slide_id === loose.id)?.stain, "PAS");
});
