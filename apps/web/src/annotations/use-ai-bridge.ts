import { useCallback, useRef } from "react";
import { type AiEditBridge, idleAiBridge } from "./ai-edit.ts";
import type { Extent } from "./shapes.ts";

export function useAiBridge() {
  const bridge = useRef<AiEditBridge>({ ...idleAiBridge });
  const onMarquee = useCallback(
    (area: Extent, additive: boolean) => bridge.current.marquee(area, additive),
    [],
  );
  return { bridge, onMarquee };
}
