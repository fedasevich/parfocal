import type { ComponentProps } from "react";
import { StageMagnification } from "./magnification-control.tsx";
import { useSlideLook } from "./slide-look.ts";

export function StageBrightMagnification({
  taskId,
  ...props
}: Omit<ComponentProps<typeof StageMagnification>, "look"> & { taskId: string | undefined }) {
  return <StageMagnification {...props} look={useSlideLook(taskId)} />;
}
