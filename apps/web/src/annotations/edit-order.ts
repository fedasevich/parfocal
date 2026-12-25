let last = 0;

export function nextEditOrder(): number {
  last += 1;
  return last;
}

export const undoesAiFirst = (ai: number | null, drawn: number | null) =>
  ai !== null && (drawn === null || ai > drawn);

export const undoesDecisionFirst = (
  decision: number | null,
  ai: number | null,
  drawn: number | null,
) => decision !== null && decision > Math.max(ai ?? 0, drawn ?? 0);

export const redoesAiFirst = (ai: number | null, drawn: number | null) =>
  ai !== null && (drawn === null || ai < drawn);
