import { useSyncExternalStore } from "react";
import { setTouring } from "../help/tour-state.ts";
import { type PlannedStep, shortStepIds } from "./short-tour-plan.ts";
import { shortSteps } from "./short-tour-steps.ts";
import { tourMenuEvent } from "./tour-menu-event.ts";
import { firstStepOf, type PlacedStep, type TourRole, tourRoles, tourSteps } from "./tour-steps.ts";

export type ShortTour = { person: string; workspace: string | null; steps: PlannedStep[] };

export type TourState = {
  index: number;
  playAll: boolean;
  acting: TourRole;
  ids?: Record<string, string>;
  short?: ShortTour;
};

export const stepsOf = ({ short, acting }: Pick<TourState, "short" | "acting">): PlacedStep[] =>
  short === undefined
    ? tourSteps
    : short.steps.map(({ id, route }, index) => ({
        ...shortSteps[id],
        route,
        advance: { kind: "next" },
        chapter: 0,
        role: acting,
        number: index + 1,
      }));

const storageKey = "parfocal.app-tour";

const listeners = new Set<() => void>();
let menuOpen = false;

const isRole = (value: unknown): value is TourRole =>
  typeof value === "string" && (tourRoles as readonly string[]).includes(value);

const isPlanned = (value: unknown): value is PlannedStep =>
  typeof value === "object" &&
  value !== null &&
  (shortStepIds as readonly unknown[]).includes((value as PlannedStep).id) &&
  typeof (value as PlannedStep).route === "string";

const isShort = (value: unknown): value is ShortTour =>
  typeof value === "object" &&
  value !== null &&
  typeof (value as ShortTour).person === "string" &&
  Array.isArray((value as ShortTour).steps) &&
  (value as ShortTour).steps.every(isPlanned);

export type TourMove = "moved" | "ended";

function read(): TourState | null {
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(storageKey) ?? "null");
    if (typeof parsed !== "object" || parsed === null) return null;
    const { index, playAll, acting, ids, short } = parsed as Record<string, unknown>;
    if (short !== undefined && !isShort(short)) return null;
    const plan = {
      acting: isRole(acting) ? acting : "owner",
      ...(short === undefined ? {} : { short }),
    };
    if (typeof index !== "number" || stepsOf(plan)[index] === undefined) return null;
    return {
      index,
      playAll: playAll === true,
      ...plan,
      ...(typeof ids === "object" && ids !== null ? { ids: ids as Record<string, string> } : {}),
    };
  } catch {
    return null;
  }
}

let current: TourState | null = read();
setTouring(current !== null);

const emit = () => {
  for (const listener of listeners) listener();
};

function write(next: TourState | null) {
  current = next;
  if (next === null) window.localStorage.removeItem(storageKey);
  else window.localStorage.setItem(storageKey, JSON.stringify(next));
  setTouring(next !== null);
  emit();
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

window.addEventListener("storage", (event) => {
  if (event.key !== storageKey) return;
  current = read();
  setTouring(current !== null);
  emit();
});

window.addEventListener(tourMenuEvent, () => {
  menuOpen = true;
  emit();
});

export const closeTourMenu = () => {
  menuOpen = false;
  emit();
};

export const useTourState = () =>
  useSyncExternalStore(
    subscribe,
    () => current,
    () => null,
  );

export const useTourMenuOpen = () =>
  useSyncExternalStore(
    subscribe,
    () => menuOpen,
    () => false,
  );

export const tourState = () => current;

export function playChapter(chapter: number, playAll: boolean) {
  const index = firstStepOf(chapter);
  if (index < 0) return;
  menuOpen = false;
  write({
    index,
    playAll,
    acting: current?.acting ?? "owner",
    ...(current?.ids ? { ids: current.ids } : {}),
  });
}

export function playShortTour(short: ShortTour, index: number) {
  write({
    index: Math.min(index, short.steps.length - 1),
    playAll: true,
    acting: current?.acting ?? "owner",
    short,
  });
}

export function goToStep(index: number): TourMove {
  if (current === null) return "ended";
  const steps = stepsOf(current);
  const step = steps[index];
  const leaving = steps[current.index];
  if (step === undefined || (!current.playAll && step.chapter !== leaving?.chapter)) {
    write(null);
    return "ended";
  }
  write({ ...current, index });
  return "moved";
}

export function skipChapter(): TourMove {
  if (current === null) return "ended";
  const next = firstStepOf((tourSteps[current.index]?.chapter ?? 0) + 1);
  if (next < 0 || !current.playAll) {
    write(null);
    return "ended";
  }
  write({ ...current, index: next });
  return "moved";
}

export const setActing = (acting: TourRole) => {
  if (current !== null) write({ ...current, acting });
};

export const endTour = () => write(null);

export const rememberedId = (key: string) => current?.ids?.[key];

export function rememberId(key: string, value: string) {
  if (current === null || current.ids?.[key] === value) return;
  current = { ...current, ids: { ...current.ids, [key]: value } };
  window.localStorage.setItem(storageKey, JSON.stringify(current));
}
