import { useState } from "react";
import type { DeviceStorage } from "../shell/device-settings.ts";
import type { CheckMemory } from "./study-model.ts";
import type { MeterSnapshot } from "./task-metrics.ts";

const carryKey = "parfocal.study.task";

export type TaskCarry = { key: string; meter?: MeterSnapshot | undefined; memory: CheckMemory };

const tabStorage = (): DeviceStorage | undefined => {
  try {
    return window.sessionStorage;
  } catch {
    return undefined;
  }
};

export function readCarry(key: string, storage = tabStorage()): TaskCarry | undefined {
  try {
    const carried = JSON.parse(storage?.getItem(carryKey) ?? "null") as TaskCarry | null;
    return carried?.key === key ? carried : undefined;
  } catch {
    return undefined;
  }
}

export function writeCarry(carry: TaskCarry, storage = tabStorage()): void {
  try {
    storage?.setItem(carryKey, JSON.stringify(carry));
  } catch {
    storage?.removeItem(carryKey);
  }
}

const draftKey = "parfocal.study.draft:";

export function useDraft<Value>(name: string, initial: Value) {
  const [value, setValue] = useState<Value>(() => {
    try {
      const kept = tabStorage()?.getItem(draftKey + name);
      return kept == null ? initial : (JSON.parse(kept) as Value);
    } catch {
      return initial;
    }
  });
  const set = (next: Value | ((before: Value) => Value)) =>
    setValue((before) => {
      const after = typeof next === "function" ? (next as (old: Value) => Value)(before) : next;
      try {
        tabStorage()?.setItem(draftKey + name, JSON.stringify(after));
      } catch {
        return after;
      }
      return after;
    });
  return [value, set] as const;
}
