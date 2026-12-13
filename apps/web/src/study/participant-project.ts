export const studyProjectPrefix = "Study ";

export const studyTaskNames = {
  review: "Study review",
  queue: "Study disagreement queue",
  annotate: "Study annotation",
  cells: "Study cell review",
} as const;

export const studySlideLabels = {
  review: "Study review 1",
  signOut: "Study review 2",
  queue: "Study queue 1",
  annotate: "Study annotate",
  cells: "Study cells",
} as const;

export type ParticipantProject = {
  projectId: string;
  reviewTask: string;
  reviewSlide: string;
  signOutSlide: string;
  queueTask: string;
  queueSlide: string;
  annotateTask: string;
  annotateSlide: string;
  cellTask: string;
  cellSlide: string;
  studyFolder?: string | undefined;
};

export type ParticipantListing = {
  projects: { id: string; name: string }[];
  tasks: { id: string; name: string; projectId: string }[];
  slides: { id: string; label: string; project: { id: string }; folder_id?: string | null }[];
};

export const participantProjectName = (code: string): string =>
  `${studyProjectPrefix}${code.trim().toUpperCase()}`;

export function participantProjectOf(
  code: string,
  listing: ParticipantListing,
): ParticipantProject | undefined {
  const name = participantProjectName(code);
  const project = listing.projects.find((row) => row.name === name);
  if (project === undefined) return undefined;
  const task = (taskName: string) =>
    listing.tasks.find((row) => row.projectId === project.id && row.name === taskName)?.id;
  const slide = (label: string) =>
    listing.slides.find((row) => row.project.id === project.id && row.label === label)?.id;
  const folderOf = (slideId: string) =>
    listing.slides.find((row) => row.id === slideId)?.folder_id ?? undefined;
  const reviewTask = task(studyTaskNames.review);
  const reviewSlide = slide(studySlideLabels.review);
  const queueTask = task(studyTaskNames.queue);
  const queueSlide = slide(studySlideLabels.queue);
  const annotateTask = task(studyTaskNames.annotate);
  const annotateSlide = slide(studySlideLabels.annotate);
  const cellTask = task(studyTaskNames.cells);
  const cellSlide = slide(studySlideLabels.cells);
  if (
    reviewTask === undefined ||
    reviewSlide === undefined ||
    queueTask === undefined ||
    queueSlide === undefined ||
    annotateTask === undefined ||
    annotateSlide === undefined ||
    cellTask === undefined ||
    cellSlide === undefined
  ) {
    return undefined;
  }
  return {
    projectId: project.id,
    reviewTask,
    reviewSlide,
    signOutSlide: slide(studySlideLabels.signOut) ?? reviewSlide,
    queueTask,
    queueSlide,
    annotateTask,
    annotateSlide,
    cellTask,
    cellSlide,
    studyFolder: folderOf(reviewSlide),
  };
}

export const participantTokens = (
  participant: ParticipantProject | null | undefined,
): Record<string, string | undefined> =>
  participant == null
    ? {}
    : {
        studyProject: participant.projectId,
        reviewTask: participant.reviewTask,
        reviewSlide: participant.reviewSlide,
        signOutSlide: participant.signOutSlide,
        queueTask: participant.queueTask,
        queueSlide: participant.queueSlide,
        annotateTask: participant.annotateTask,
        annotateSlide: participant.annotateSlide,
        cellTask: participant.cellTask,
        cellSlide: participant.cellSlide,
        studyFolder: participant.studyFolder,
      };
