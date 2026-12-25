import type { ViewerModule } from "./magnification-control.tsx";
import type { ScanTissue } from "./tissue-scan.ts";
import { useTissueScan } from "./use-tissue-scan.ts";
import type { ViewerEngine } from "./viewer-engine.ts";

export function ScanKeys({
  engine,
  module,
  host,
  tissue,
}: {
  engine: ViewerEngine;
  module: ViewerModule;
  host: HTMLDivElement;
  tissue: ScanTissue | null;
}) {
  const { scan, arrived } = useTissueScan(engine, module, host, tissue, true);
  return (
    <div
      hidden
      data-testid="tissue-scan"
      data-step={scan?.step ?? 0}
      data-fields={scan?.path.length ?? ""}
      data-arrived={arrived}
      data-basis={tissue === null ? "slide" : "tissue"}
    />
  );
}
