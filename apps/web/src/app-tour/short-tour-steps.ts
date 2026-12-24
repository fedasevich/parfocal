import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import type { ShortStepId } from "./short-tour-plan.ts";

type ShortStep = { anchor: string; text: MessageDescriptor };

export const shortSteps: Record<ShortStepId, ShortStep> = {
  home: {
    anchor: "sidebar",
    text: msg`This is Home, and this list opens every other page. The ring shows the control each step is about. Press Next to go on.`,
  },
  "new-project": {
    anchor: "top-new-project",
    text: msg`You are in no project yet. New project makes one for your own slides, or a colleague adds you to theirs and it shows in the list on the left.`,
  },
  upload: {
    anchor: "upload-drop",
    text: msg`Drop slides, AI results or a whole folder here. The app pairs each result with its slide before anything is uploaded.`,
  },
  project: {
    anchor: "project-tabs",
    text: msg`A project keeps its slides, its review tasks and its settings in these three tabs.`,
  },
  "new-task": {
    anchor: "project-new-task",
    text: msg`New review task hands slides to reviewers. Pick the slides, the people and what to check, then send it.`,
  },
  queue: {
    anchor: '[data-slot="table-container"]|main',
    text: msg`When reviewers differ, each object they disagree on gets a row here. Decide it yourself or ask an adjudicator.`,
  },
  report: {
    anchor: '[data-slot="report-sheet"]|main',
    text: msg`After sign off the evaluation compares the AI with the final answers. Share it by link or export a PDF.`,
  },
  "my-work": {
    anchor: "my-work-tabs",
    text: msg`Work that others hand to you waits in My work. To review lists your open tasks and All slides every slide you can see.`,
  },
  review: {
    anchor: "decision-buttons|mode-switch",
    text: msg`Guided review shows one object of your task at a time. Agree, Disagree or Not sure saves at once and moves to the next object.`,
  },
  annotate: {
    anchor: "#annotate-task-panel|mode-switch",
    text: msg`In an annotate task you draw and correct objects on the slide. This panel says what is asked and how far you are.`,
  },
  adjudicate: {
    anchor: 'decision-buttons|[data-slot="review-top-bar"]',
    text: msg`Reviewers disagreed on these objects and you were asked to settle them. Your decision goes back to the person who asked.`,
  },
  slide: {
    anchor: "#magnification-bar",
    text: msg`This is a slide. Drag to move, scroll to zoom, or pick a magnification here.`,
  },
  search: {
    anchor: "top-search",
    text: msg`Search finds slides, folders, tasks and people from any page.`,
  },
  account: {
    anchor: "account-menu",
    text: msg`Your account menu holds Settings and Help, where you can take this tour again. Tour of the app shows every screen, chapter by chapter.`,
  },
};
