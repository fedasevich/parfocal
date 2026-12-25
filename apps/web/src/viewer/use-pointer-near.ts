import { type RefObject, useEffect, useRef, useState } from "react";

export const nearReachPx = 40;

export type NearBox = {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
};

export function isNear(box: NearBox, x: number, y: number, reach = nearReachPx): boolean {
  const dx = Math.max(box.x - x, 0, x - (box.x + box.width));
  const dy = Math.max(box.y - y, 0, y - (box.y + box.height));
  return Math.hypot(dx, dy) <= reach;
}

export function usePointerNear(frame: RefObject<HTMLElement | null>, box: NearBox | null): boolean {
  const [near, setNear] = useState(false);
  const latest = useRef(box);
  latest.current = box;
  useEffect(() => {
    const onMove = (event: PointerEvent) => {
      const node = frame.current;
      const now = latest.current;
      if (node === null || now === null || event.pointerType === "touch") return setNear(false);
      const bounds = node.getBoundingClientRect();
      setNear(isNear(now, event.clientX - bounds.left, event.clientY - bounds.top));
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    return () => window.removeEventListener("pointermove", onMove);
  }, [frame]);
  return near;
}
