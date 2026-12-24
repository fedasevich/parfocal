export const shortStepIds = [
  "home",
  "new-project",
  "upload",
  "project",
  "new-task",
  "queue",
  "report",
  "my-work",
  "review",
  "annotate",
  "adjudicate",
  "slide",
  "search",
  "account",
] as const;

export type ShortStepId = (typeof shortStepIds)[number];

export type PlannedStep = { id: ShortStepId; route: string };

export type SlideOnTask = { projectId: string; slideId: string; taskId: string };

export type ShortTourFacts = {
  createsProjects: boolean;
  projectId?: string | undefined;
  managedProjectId?: string | undefined;
  queueTaskId?: string | undefined;
  reportTaskId?: string | undefined;
  review?: SlideOnTask | undefined;
  annotate?: SlideOnTask | undefined;
  adjudicationTaskId?: string | undefined;
  slide?: { projectId: string; slideId: string } | undefined;
};

export const longestShortTour = 10;

const leftOutFirst: readonly ShortStepId[] = ["search", "project", "annotate"];

const onTask = ({ projectId, slideId, taskId }: SlideOnTask, mode: string) =>
  `/projects/${projectId}/slides/${slideId}?task=${taskId}&mode=${mode}`;

export function planShortTour(facts: ShortTourFacts): PlannedStep[] {
  const { managedProjectId: managed, review, annotate, slide } = facts;
  const works = review !== undefined || annotate !== undefined || managed !== undefined;
  const steps: (PlannedStep | false | undefined)[] = [
    { id: "home", route: "/" },
    facts.projectId === undefined && facts.createsProjects && { id: "new-project", route: "/" },
    managed !== undefined && { id: "upload", route: `/projects/${managed}/upload` },
    facts.projectId !== undefined && {
      id: "project",
      route: `/projects/${managed ?? facts.projectId}`,
    },
    managed !== undefined && { id: "new-task", route: `/projects/${managed}` },
    facts.queueTaskId !== undefined && {
      id: "queue",
      route: `/tasks/${facts.queueTaskId}/disagreements`,
    },
    facts.reportTaskId !== undefined && {
      id: "report",
      route: `/tasks/${facts.reportTaskId}/evaluation`,
    },
    { id: "my-work", route: "/my-work" },
    review && { id: "review", route: onTask(review, "guided") },
    annotate && { id: "annotate", route: onTask(annotate, "annotate") },
    facts.adjudicationTaskId !== undefined && {
      id: "adjudicate",
      route: `/tasks/${facts.adjudicationTaskId}/adjudicate`,
    },
    !works &&
      slide !== undefined && {
        id: "slide",
        route: `/projects/${slide.projectId}/slides/${slide.slideId}`,
      },
    { id: "search", route: "/" },
    { id: "account", route: "/" },
  ];
  const planned = steps.filter((step): step is PlannedStep => typeof step === "object");
  const extra = leftOutFirst
    .filter((id) => planned.some((step) => step.id === id))
    .slice(0, Math.max(0, planned.length - longestShortTour));
  return planned.filter((step) => !extra.includes(step.id));
}
