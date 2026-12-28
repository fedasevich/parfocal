const earlyLifetimeMs = 10_000;
const sameOpeningMs = 2_000;

const held = new Map<string, { readonly at: number; readonly answer: Promise<unknown> }>();
const taken = new Map<string, number>();

export function readEarly(
  key: string,
  read: () => Promise<unknown>,
  openedAt: number,
  now = Date.now(),
): void {
  if ((taken.get(key) ?? Number.NEGATIVE_INFINITY) >= openedAt) return;
  const waiting = held.get(key);
  if (waiting !== undefined && openedAt - waiting.at <= sameOpeningMs) return;
  const answer = read();
  answer.catch(() => {});
  held.set(key, { at: now, answer });
}

export function takeEarly<T>(key: string, read: () => Promise<T>, now = Date.now()): Promise<T> {
  const waiting = held.get(key);
  held.delete(key);
  taken.set(key, now);
  if (waiting === undefined || now - waiting.at > earlyLifetimeMs) return read();
  return (waiting.answer as Promise<T>).catch(read);
}

export const earlyKeys = {
  annotations: (slideId: string) => `annotations:${slideId}`,
  groups: (slideId: string, taskId: string | null) => `groups:${taskId ?? ""}:${slideId}`,
  reviewed: (taskId: string, slideId: string) => `reviewed:${taskId}:${slideId}`,
};
