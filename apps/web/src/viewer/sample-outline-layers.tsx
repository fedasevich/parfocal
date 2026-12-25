import { useSavedOutlineMode } from "../shell/outline-mode-setting.ts";
import type { ViewerModule } from "./magnification-control.tsx";
import { ObjectDrawLayer } from "./object-draw-layer.tsx";
import { OutlineLayer } from "./outline-layer.tsx";
import { OutlineModeCard } from "./stage-display.tsx";
import type { ScanTissue } from "./tissue-scan.ts";
import type { ViewerEngine } from "./viewer-engine.ts";

export function SampleOutlineLayers({
  taskId,
  ...drawn
}: {
  engine: ViewerEngine;
  module: ViewerModule;
  taskId: string | undefined;
  tissue: ScanTissue | null;
}) {
  const [mode, setMode] = useSavedOutlineMode();
  return (
    <>
      <OutlineLayer {...drawn} mode={mode} />
      {taskId === undefined ? null : <ObjectDrawLayer {...drawn} taskId={taskId} />}
      <OutlineModeCard mode={mode} onMode={setMode} />
    </>
  );
}
