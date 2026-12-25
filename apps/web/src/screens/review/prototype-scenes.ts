import { linkOptions } from "@tanstack/react-router";
import { slideLink } from "../../flow-map/targets.ts";
import { type LivePlace, placeOfGuidedScene } from "../../viewer/old-scenes.ts";

const guidedEntries: { key: string; place: LivePlace; label: string; note: string }[] = [
  {
    key: "first",
    place: placeOfGuidedScene("first"),
    label: "First time",
    note: "Four tips over the slide on a first visit",
  },
  {
    key: "region",
    place: placeOfGuidedScene("region"),
    label: "A tumor region",
    note: "T5 with Agree, Disagree and Not sure",
  },
  {
    key: "note",
    place: placeOfGuidedScene("note"),
    label: "A decided region",
    note: "T2 with its decision and Change",
  },
  {
    key: "comments",
    place: placeOfGuidedScene("comments"),
    label: "Comments on T2",
    note: "The thread in the Comments tab",
  },
  {
    key: "grid",
    place: placeOfGuidedScene("grid"),
    label: "A cell",
    note: "T2·C204 with its type",
  },
  {
    key: "display",
    place: placeOfGuidedScene("display"),
    label: "Display",
    note: "The Display tab, with the order locked by the task",
  },
  {
    key: "submitfail",
    place: placeOfGuidedScene("submitfail"),
    label: "Issue · submit failed",
    note: "Every submit is refused, nothing is lost",
  },
  {
    key: "connlost",
    place: placeOfGuidedScene("connlost"),
    label: "Issue · connection lost",
    note: "A decision waits to be saved",
  },
  {
    key: "slidefail",
    place: placeOfGuidedScene("slidefail"),
    label: "Issue · slide fails to load",
    note: "Tiles missing at high magnification",
  },
  {
    key: "noresults",
    place: placeOfGuidedScene("noresults"),
    label: "Issue · no results",
    note: "The slide has nothing to decide",
  },
  {
    key: "withdrawn",
    place: placeOfGuidedScene("withdrawn"),
    label: "Issue · task withdrawn",
    note: "The decided slides are kept",
  },
  {
    key: "signedoff",
    place: placeOfGuidedScene("signedoff"),
    label: "Read-only after sign-off",
    note: "Changes need an amendment",
  },
];

export function reviewPrototypeLinks(projectId: string, taskId: string, slideId: string) {
  const ids = { researchProject: projectId, task: taskId, slide: slideId };
  return [
    ...guidedEntries.map(({ key, place, label, note }) => ({
      key: `guided-${key}`,
      label: `Guided review · ${label}`,
      note,
      link: slideLink(ids, place),
    })),
    {
      key: "gallery-grid",
      label: "Cells on the slide",
      note: "The cells strip over the slide",
      link: slideLink(ids, { mode: "cells" }),
    },
    {
      key: "comments",
      label: "Comments on IDs",
      note: "Threads on A1 with T2 open on the slide",
      link: linkOptions({
        to: "/tasks/$taskId/comments",
        params: { taskId },
        search: { slide: slideId, thread: "T2" },
      }),
    },
  ];
}
