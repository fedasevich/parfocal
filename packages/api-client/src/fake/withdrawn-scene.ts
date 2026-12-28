import type { ReviewTask } from "../generated/api.ts";
import { annotateStubTaskId } from "./scenario-review.ts";
import { fakeViewerIssue } from "./viewer-scene.ts";

export const fakeWithdrawnAt = "2026-10-16T09:30:00Z";

export const restoredTasks = new Set<string>();

export const withdrawnInScene = (tasks: ReviewTask[]): ReviewTask[] =>
  fakeViewerIssue() === "withdrawn"
    ? tasks.map((task) =>
        restoredTasks.has(task.id) || task.id === annotateStubTaskId
          ? task
          : { ...task, withdrawn_at: fakeWithdrawnAt },
      )
    : tasks;
