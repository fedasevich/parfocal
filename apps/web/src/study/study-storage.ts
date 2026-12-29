import { z } from "zod";
import type { DeviceStorage } from "../shell/device-settings.ts";
import { type ActiveGuard, parseState, type StudyState } from "./study-model.ts";

const studyKey = "parfocal.study";
const guardKey = "parfocal.study.guard";
const blocksKey = "parfocal.study.blocks";

const browserStorage = (): DeviceStorage | undefined => {
  try {
    return window.localStorage;
  } catch {
    return undefined;
  }
};

const unkept = new WeakMap<DeviceStorage, string>();

export function readStudy(storage = browserStorage()): StudyState {
  return parseState(readStudyRaw(storage));
}

export const studyFitsDevice = (storage = browserStorage()): boolean =>
  storage === undefined || !unkept.has(storage);

const studyListeners = new Set<() => void>();

export function subscribeStudy(listener: () => void): () => void {
  studyListeners.add(listener);
  return () => {
    studyListeners.delete(listener);
  };
}

export function readStudyRaw(storage = browserStorage()): string | null {
  try {
    if (storage === undefined) return null;
    return unkept.get(storage) ?? storage.getItem(studyKey);
  } catch {
    return null;
  }
}

export function writeStudy(state: StudyState, storage = browserStorage()): void {
  const text = JSON.stringify(state);
  if (storage !== undefined) {
    try {
      storage.setItem(studyKey, text);
      unkept.delete(storage);
    } catch {
      unkept.set(storage, text);
    }
  }
  for (const listener of studyListeners) listener();
}

export function updateStudy(
  change: (state: StudyState) => StudyState,
  storage = browserStorage(),
): StudyState {
  const next = change(readStudy(storage));
  writeStudy(next, storage);
  return next;
}

const guardSchema = z.object({
  sessionId: z.string(),
  taskId: z.string(),
  where: z.string(),
  stayOn: z.array(z.string()),
});

const blockLogSchema = z.array(
  z.object({
    sessionId: z.string(),
    taskId: z.string(),
    at: z.number(),
    to: z.string(),
  }),
);

export type BlockLogEntry = z.infer<typeof blockLogSchema>[number];

export function readGuard(storage = browserStorage()): ActiveGuard | undefined {
  try {
    const raw = storage?.getItem(guardKey);
    if (raw === null || raw === undefined) return undefined;
    const parsed = guardSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : undefined;
  } catch {
    return undefined;
  }
}

export function writeGuard(guard: ActiveGuard | undefined, storage = browserStorage()): void {
  try {
    if (guard === undefined) storage?.removeItem(guardKey);
    else storage?.setItem(guardKey, JSON.stringify(guard));
  } catch {
    storage?.removeItem(guardKey);
  }
}

export function readBlockLog(storage = browserStorage()): BlockLogEntry[] {
  try {
    const parsed = blockLogSchema.safeParse(JSON.parse(storage?.getItem(blocksKey) ?? "[]"));
    return parsed.success ? parsed.data : [];
  } catch {
    return [];
  }
}

export function appendBlock(entry: BlockLogEntry, storage = browserStorage()): void {
  try {
    storage?.setItem(blocksKey, JSON.stringify([...readBlockLog(storage), entry]));
  } catch {
    storage?.removeItem(blocksKey);
  }
}

export function clearBlockLog(storage = browserStorage()): void {
  try {
    storage?.removeItem(blocksKey);
  } catch {
    return;
  }
}
