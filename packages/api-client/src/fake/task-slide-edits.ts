export type SlideEdits = { removed: Set<string>; added: string[] };

const edits = new Map<string, SlideEdits>();

export const slideEditsOf = (taskId: string): SlideEdits => {
  const found = edits.get(taskId);
  if (found) return found;
  const fresh: SlideEdits = { removed: new Set(), added: [] };
  edits.set(taskId, fresh);
  return fresh;
};
