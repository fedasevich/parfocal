import { useCallback, useEffect, useMemo, useSyncExternalStore } from "react";
import { useBindings } from "../keys/personal-keys.ts";
import { useHotkeys } from "../keys/use-hotkeys.ts";
import type { ViewerEngine } from "./viewer-engine.ts";

export type HiddenClasses = ReadonlySet<string>;

type State = {
  readonly hidden: HiddenClasses;
  readonly objects: ReadonlySet<string>;
  readonly named: ReadonlyMap<string, string[]>;
};

const nothing: State = { hidden: new Set(), objects: new Set(), named: new Map() };
const states = new WeakMap<ViewerEngine, State>();
const listeners = new Set<() => void>();

const nameKey = (name: string) => name.toLowerCase();

const stateOf = (engine: ViewerEngine | null) =>
  (engine === null ? undefined : states.get(engine)) ?? nothing;

function change(engine: ViewerEngine, next: Partial<State>) {
  states.set(engine, { ...stateOf(engine), ...next });
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export const isClassHidden = (hidden: HiddenClasses, name: string | null | undefined) =>
  name !== null && name !== undefined && hidden.has(nameKey(name));

export const isObjectHidden = (engine: ViewerEngine, id: string) => stateOf(engine).objects.has(id);

export function useHiddenObjects(engine: ViewerEngine): ReadonlySet<string> {
  return useSyncExternalStore(subscribe, () => stateOf(engine).objects);
}

export function useTellHiddenObjects(engine: ViewerEngine, ids: readonly string[]) {
  const key = JSON.stringify(ids);
  useEffect(() => {
    if (key === "[]" && stateOf(engine).objects.size === 0) return;
    change(engine, { objects: new Set(JSON.parse(key) as string[]) });
  }, [engine, key]);
}

export function setClassShown(engine: ViewerEngine, name: string, shown: boolean): void {
  const hidden = new Set(stateOf(engine).hidden);
  if (shown) hidden.delete(nameKey(name));
  else hidden.add(nameKey(name));
  change(engine, { hidden });
}

export function useHiddenClasses(engine: ViewerEngine | null): HiddenClasses {
  return useSyncExternalStore(subscribe, () => stateOf(engine).hidden);
}

export function useHiddenClassIds(
  engine: ViewerEngine | null,
  classes: readonly { readonly id: string; readonly name: string }[],
): ReadonlySet<string> {
  const hidden = useHiddenClasses(engine);
  return useMemo(
    () => new Set(classes.filter(({ name }) => isClassHidden(hidden, name)).map(({ id }) => id)),
    [hidden, classes],
  );
}

export function classOrder(named: ReadonlyMap<string, readonly string[]>): string[] {
  const found = new Map<string, string>();
  for (const names of named.values())
    for (const name of names) if (!found.has(nameKey(name))) found.set(nameKey(name), name);
  return [...found.values()];
}

export function useNamedClasses(engine: ViewerEngine, owner: string, names: readonly string[]) {
  const key = JSON.stringify(names);
  useEffect(() => {
    change(engine, {
      named: new Map(stateOf(engine).named).set(owner, JSON.parse(key) as string[]),
    });
    return () => {
      const named = new Map(stateOf(engine).named);
      named.delete(owner);
      change(engine, { named });
    };
  }, [engine, owner, key]);
}

type ClassRow = { readonly name: string; readonly color: string; readonly count: number };

export function useClassSwitches(engine: ViewerEngine, rows: readonly ClassRow[]) {
  const hidden = useHiddenClasses(engine);
  const named = useSyncExternalStore(subscribe, () => stateOf(engine).named);
  const order = useMemo(() => classOrder(named).map(nameKey), [named]);
  return {
    rows: rows.map((row) => {
      const at = order.indexOf(nameKey(row.name)) + 1;
      return {
        ...row,
        visible: !isClassHidden(hidden, row.name),
        ...(at >= 1 && at <= 9 ? { action: `classn:${at}` } : {}),
      };
    }),
    onVisibleChange: useCallback(
      (name: string, shown: boolean) => setClassShown(engine, name, shown),
      [engine],
    ),
  };
}

export function ClassKeys({ engine }: { engine: ViewerEngine }) {
  const bindings = useBindings(["viewer"], ["classn"]);
  useHotkeys(bindings, (fired) => {
    if (fired.phase !== "press") return;
    const { named, hidden } = stateOf(engine);
    const name = classOrder(named)[Number(fired.action.split(":")[1]) - 1];
    if (name !== undefined) setClassShown(engine, name, isClassHidden(hidden, name));
  });
  return null;
}
