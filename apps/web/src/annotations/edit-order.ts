let last = 0;

export function nextEditOrder(): number {
  last += 1;
  return last;
}

export const undoesAiFirst = (ai: number | null, drawn: number | null) =>
  ai !== null && (drawn === null || ai > drawn);

export const redoesAiFirst = (ai: number | null, drawn: number | null) =>
  ai !== null && (drawn === null || ai < drawn);
