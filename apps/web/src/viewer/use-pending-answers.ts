import { useEffect, useState } from "react";
import type { Count } from "../screens/review/decision-style.ts";

export function usePendingAnswers(decisions: ReadonlyMap<string, unknown>) {
  const [pending, setPending] = useState<ReadonlyMap<string, Count>>(new Map());
  const letGo = (object: string) =>
    setPending((before) => {
      if (!before.has(object)) return before;
      const next = new Map(before);
      next.delete(object);
      return next;
    });
  const hold = (object: string, value: Count) =>
    setPending((before) => new Map(before).set(object, value));
  const savedKey = [...decisions.keys()].join();
  useEffect(() => {
    const saved = savedKey.split(",");
    setPending((before) => {
      const kept = [...before].filter(([object]) => !saved.includes(object));
      return kept.length === before.size ? before : new Map(kept);
    });
  }, [savedKey]);
  return { pending, setPending, hold, letGo };
}
