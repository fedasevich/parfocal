import type { SlideLook } from "@parfocal/ui/components/brightness-popover";
import { useMyDisplay } from "../screens/review/use-my-display.ts";
import { lookOf } from "./look-lock.ts";
import { useSlideBrightness } from "./slide-brightness.ts";
import { useSlideContrast } from "./slide-contrast.ts";

export function useSlideLook(taskId: string | undefined): SlideLook {
  const [brightness, onBrightnessChange] = useSlideBrightness();
  const [contrast, onContrastChange] = useSlideContrast();
  const lock = useMyDisplay(taskId)?.task.slide_look;
  return { ...lookOf({ brightness, contrast }, lock), onBrightnessChange, onContrastChange };
}
