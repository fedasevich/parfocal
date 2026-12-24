import type { ComponentProps } from "react";
import { PolygonLayer } from "../annotations/polygon-layer.tsx";
import { useStageDisplay } from "./stage-display.tsx";

export function StagePolygonLayer({
  taskId,
  ...layer
}: Omit<ComponentProps<typeof PolygonLayer>, "opacity"> & { taskId: string | undefined }) {
  const { opacity } = useStageDisplay(taskId);
  return <PolygonLayer {...layer} opacity={opacity / 100} />;
}
