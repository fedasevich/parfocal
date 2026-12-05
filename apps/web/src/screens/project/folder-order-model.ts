export function moveFolderTo(
  ids: readonly string[],
  fromId: string,
  toId: string,
): string[] | null {
  const fromIndex = ids.indexOf(fromId);
  const toIndex = ids.indexOf(toId);
  if (fromIndex === -1 || toIndex === -1 || fromIndex === toIndex) return null;
  const next = [...ids];
  next.splice(fromIndex, 1);
  next.splice(toIndex, 0, fromId);
  return next;
}

export function stepFolderOrder(
  ids: readonly string[],
  folderId: string,
  delta: -1 | 1,
): string[] | null {
  const index = ids.indexOf(folderId);
  const target = index + delta;
  if (index === -1 || target < 0 || target >= ids.length) return null;
  const next = [...ids];
  const [moved] = next.splice(index, 1);
  if (moved === undefined) return null;
  next.splice(target, 0, moved);
  return next;
}
