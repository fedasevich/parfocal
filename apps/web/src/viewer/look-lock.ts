import type { TaskDisplaySettings } from "@parfocal/api-client";
import type { SlideLook } from "@parfocal/ui/components/brightness-popover";

type LookLock = TaskDisplaySettings["slide_look"];

export function lookOf(
  own: { brightness: number; contrast: number },
  lock: LookLock,
): Pick<SlideLook, "brightness" | "contrast" | "locked"> {
  const brightness = lock?.brightness ?? null;
  const contrast = lock?.contrast ?? null;
  return {
    brightness: brightness ?? own.brightness,
    contrast: contrast ?? own.contrast,
    ...(lock
      ? {
          locked: {
            brightness: brightness !== null,
            contrast: contrast !== null,
            reason: lock.reason,
          },
        }
      : {}),
  };
}
