import { useEffect, useRef } from "react";
import { useEscInside } from "../keys/esc-inside.ts";
import { useEscRegistry } from "../keys/esc-owner.tsx";

const doubleClickMs = 400;

export type StageClick = {
  readonly hit: string | null;
  readonly onTissue: boolean;
  readonly at: number;
};

export function useUnselect({
  enabled,
  current,
  isCell,
  onPick,
  onClear,
}: {
  enabled: boolean;
  current: string | null;
  isCell: (id: string) => boolean;
  onPick: (id: string) => void;
  onClear: () => void;
}) {
  const registry = useEscRegistry();
  const inside = useEscInside();
  const clear = useRef(onClear);
  clear.current = onClear;
  const lastCell = useRef<string | null>(null);
  if (current !== null && isCell(current)) lastCell.current = current;
  const pickedAt = useRef(Number.NEGATIVE_INFINITY);
  const chosen = useRef<string | null>(null);
  const selected = enabled && current !== null;
  useEffect(() => {
    if (current !== chosen.current) chosen.current = null;
  }, [current]);
  useEffect(() => {
    if (!selected) return;
    return registry?.add("selection", {
      open: () => !inside.current,
      peel: () => clear.current(),
    });
  }, [registry, inside, selected]);
  const click = ({ hit, onTissue, at }: StageClick) => {
    if (hit !== null && (hit !== current || hit !== chosen.current)) {
      pickedAt.current = at;
      chosen.current = hit;
      if (hit !== current) onPick(hit);
      return;
    }
    if (!selected || at - pickedAt.current < doubleClickMs) return;
    if (hit === null ? onTissue : isCell(hit)) onClear();
  };
  return { click, lastCell: lastCell.current };
}
