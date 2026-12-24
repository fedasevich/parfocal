import type { ComponentProps } from "react";
import { StageMagnification } from "./magnification-control.tsx";
import { useSlideBrightness } from "./slide-brightness.ts";

export function StageBrightMagnification(
  props: Omit<ComponentProps<typeof StageMagnification>, "brightness" | "onBrightnessChange">,
) {
  const [brightness, setBrightness] = useSlideBrightness();
  return (
    <StageMagnification {...props} brightness={brightness} onBrightnessChange={setBrightness} />
  );
}
