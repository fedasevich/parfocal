import assert from "node:assert/strict";
import { test } from "node:test";
import {
  longestShortTour,
  planShortTour,
  type ShortTourFacts,
  shortStepIds,
} from "../src/app-tour/short-tour-plan.ts";
import {
  offerShows,
  progressAt,
  progressOf,
  resumeIndex,
  tourFinished,
} from "../src/help/tour-progress.ts";

const work = { projectId: "p1", slideId: "s1", taskId: "t1" };
const everything: ShortTourFacts = {
  createsProjects: true,
  projectId: "p1",
  managedProjectId: "p2",
  queueTaskId: "t2",
  reportTaskId: "t3",
  review: work,
  annotate: { ...work, taskId: "t4" },
  adjudicationTaskId: "t5",
  slide: { projectId: "p1", slideId: "s1" },
};
const ids = (facts: ShortTourFacts) => planShortTour(facts).map((step) => step.id);

test("a person with no project and no task gets only pages that open for them", () => {
  assert.deepEqual(planShortTour({ createsProjects: true }), [
    { id: "home", route: "/" },
    { id: "new-project", route: "/" },
    { id: "my-work", route: "/my-work" },
    { id: "search", route: "/" },
    { id: "account", route: "/" },
  ]);
  assert.deepEqual(ids({ createsProjects: false }), ["home", "my-work", "search", "account"]);
});

test("a reviewer sees their task and never upload, new task or sign off pages", () => {
  const steps = planShortTour({ createsProjects: true, projectId: "p1", review: work });
  assert.deepEqual(
    steps.map((step) => step.id),
    ["home", "project", "my-work", "review", "search", "account"],
  );
  assert.equal(steps[3]?.route, "/projects/p1/slides/s1?task=t1&mode=guided");
  assert.ok(steps.every((step) => !step.route.includes("sign-off")));
});

test("a researcher gets the project they manage, and a viewer gets a slide", () => {
  const managed = planShortTour({
    createsProjects: true,
    projectId: "p1",
    managedProjectId: "p2",
    slide: { projectId: "p1", slideId: "s1" },
  });
  assert.deepEqual(
    managed.map((step) => step.id),
    ["home", "upload", "project", "new-task", "my-work", "search", "account"],
  );
  assert.equal(managed[2]?.route, "/projects/p2");
  assert.ok(
    ids({
      createsProjects: true,
      projectId: "p1",
      slide: { projectId: "p1", slideId: "s1" },
    }).includes("slide"),
  );
});

test("the longest tour fits the saved progress and keeps its first and last step", () => {
  const planned = ids(everything);
  assert.equal(planned.length, longestShortTour);
  assert.equal(longestShortTour, tourFinished);
  assert.equal(planned[0], "home");
  assert.equal(planned.at(-1), "account");
  assert.ok(planned.every((id) => shortStepIds.includes(id)));
});

test("stopping keeps the place, also after going back, and finishing starts again", () => {
  assert.equal(progressAt(3, 7, 0), 3);
  assert.equal(progressAt(2, 7, 5), 2);
  assert.equal(progressAt(7, 7, 6), tourFinished);
  assert.equal(progressAt(0, 7, tourFinished), tourFinished);
  assert.equal(resumeIndex(4), 4);
  assert.equal(resumeIndex(tourFinished), 0);
});

test("the offer shows only to someone who has not started, finished or declined", () => {
  assert.ok(offerShows(progressOf(undefined)));
  assert.ok(!offerShows(progressOf(3)));
  assert.ok(!offerShows(progressOf(99)));
});
