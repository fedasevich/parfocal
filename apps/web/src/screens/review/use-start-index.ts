import { type Dispatch, type SetStateAction, useState } from "react";

export function useStartIndex(
  ids: readonly string[],
  settled: boolean,
  start: () => number,
): [number, Dispatch<SetStateAction<number>>] {
  const [index, setIndex] = useState(start);
  const [opened, setOpened] = useState({ ids, index, settled });
  if (opened.settled || !settled) return [index, setIndex];
  const moved = index !== opened.index;
  const kept = moved ? ids.indexOf(opened.ids[index] ?? "") : start();
  const now = kept < 0 ? index : kept;
  setOpened({ ids, index: now, settled });
  if (now !== index) setIndex(now);
  return [now, setIndex];
}
