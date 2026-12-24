export const tourFinished = 10;

export const tourDone = (progress: number): boolean => progress >= tourFinished;

export const resumeIndex = (progress: number): number => (tourDone(progress) ? 0 : progress);

export const offerShows = (progress: number): boolean => progress === 0;

export const progressAt = (index: number, steps: number, saved: number): number => {
  if (index >= steps) return tourFinished;
  return index === 0 && tourDone(saved) ? saved : index;
};

export const progressOf = (value: unknown): number =>
  typeof value === "number" && Number.isInteger(value) && value >= 0
    ? Math.min(value, tourFinished)
    : 0;
