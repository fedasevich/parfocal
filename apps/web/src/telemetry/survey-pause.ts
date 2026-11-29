let holds = 0;

export function holdSurveyPause(): () => void {
  holds += 1;
  return () => {
    holds -= 1;
  };
}

export const surveyPauseHeld = (): boolean => holds > 0;
