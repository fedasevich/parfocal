import type { Home } from "@parfocal/api-client";
import type { ScenarioIds } from "./targets.ts";

export function scenarioIdsFrom(home: Home | undefined): ScenarioIds | undefined {
  if (home === undefined) return undefined;
  if (home.resume !== null) {
    return {
      researchProject: home.resume.project.id,
      task: home.resume.task_id,
      slide: home.resume.slide_id,
    };
  }
  const task = home.tasks.find((candidate) => candidate.next_slide_id !== null);
  if (task?.next_slide_id == null) return undefined;
  return { researchProject: task.project.id, task: task.id, slide: task.next_slide_id };
}
