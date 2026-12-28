const earlyLifetimeMs = 30_000;

const held = new Map<string, { readonly at: number; readonly answer: Promise<unknown> }>();

export function readEarly(key: string, read: () => Promise<unknown>, now = Date.now()): void {
  const taken = held.get(key);
  if (taken !== undefined && now - taken.at <= earlyLifetimeMs) return;
  const answer = read();
  answer.catch(() => {});
  held.set(key, { at: now, answer });
}

export function takeEarly<T>(key: string, read: () => Promise<T>, now = Date.now()): Promise<T> {
  const taken = held.get(key);
  held.delete(key);
  if (taken === undefined || now - taken.at > earlyLifetimeMs) return read();
  return (taken.answer as Promise<T>).catch(read);
}

export const earlyKeys = {
  annotations: (slideId: string) => `annotations:${slideId}`,
  groups: (slideId: string, taskId: string | null) => `groups:${taskId ?? ""}:${slideId}`,
  reviewed: (taskId: string, slideId: string) => `reviewed:${taskId}:${slideId}`,
};
