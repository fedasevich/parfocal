import assert from "node:assert/strict";
import { test } from "node:test";
import { type LiveSlideRow, liveSlideGroups, liveSlideList } from "../src/viewer/live-slides.ts";

const slide = (id: string, reviews: LiveSlideRow["reviews"] = []): LiveSlideRow => ({
  id,
  label: id,
  folder: null,
  status: "in-review",
  result_sets: [],
  reviews,
});

test("a slide that another reviewer submitted is still to review for me", () => {
  const slides = [
    slide("a"),
    slide("b", [
      { task_id: "t", user_id: "other", state: "submitted" },
      { task_id: "t", user_id: "me", state: "in-review" },
    ]),
  ];
  const list = liveSlideList({
    slideId: "a",
    slides,
    taskSlideIds: ["a", "b"],
    folderSlideIds: undefined,
  });
  const groups = liveSlideGroups({
    slideId: "a",
    list,
    slides,
    folderSlides: undefined,
    task: { id: "t", slideIds: ["a", "b"] },
    me: "me",
  });
  assert.equal(groups.folderRows[1]?.status.label, "To review");
});
