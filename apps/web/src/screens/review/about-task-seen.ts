const seenKey = "parfocal.task-about-seen";

export interface SeenStorage {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
}

export function hashTaskDescription(description: string): string {
  let hash = 2166136261;
  for (let i = 0; i < description.length; i += 1) {
    hash ^= description.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}

export function seenTaskEntry(taskId: string, description: string): string {
  return `${taskId}:${hashTaskDescription(description)}`;
}

function readSeen(storage: SeenStorage): string[] {
  try {
    const parsed: unknown = JSON.parse(storage.getItem(seenKey) ?? "[]");
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === "string") : [];
  } catch {
    return [];
  }
}

export function shouldOpenAboutTask(
  storage: SeenStorage,
  taskId: string,
  description: string,
): boolean {
  return !readSeen(storage).includes(seenTaskEntry(taskId, description));
}

export function rememberAboutTaskSeen(
  storage: SeenStorage,
  taskId: string,
  description: string,
): void {
  const entry = seenTaskEntry(taskId, description);
  const seen = readSeen(storage);
  if (seen.includes(entry)) return;
  const next = seen.filter((item) => item !== taskId && !item.startsWith(`${taskId}:`));
  try {
    storage.setItem(seenKey, JSON.stringify([...next, entry]));
  } catch {
    return;
  }
}
