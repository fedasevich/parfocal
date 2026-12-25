import { type ComponentProps, type ReactNode, type RefObject, useState } from "react";
import { SharedSmartServicesContext } from "../aiseg/shared-smart-services.ts";
import type { SmartServicesLoader } from "../aiseg/smart-services.ts";
import { EscProvider } from "../keys/esc-owner.tsx";
import { CellHoverContext, createCellHoverStore } from "./cell-hover-store.ts";
import { type DecisionUndoBridge, DecisionUndoContext } from "./use-decision-undo.ts";

export function StageProviders({
  esc,
  decisions,
  smart,
  children,
}: {
  esc: ComponentProps<typeof EscProvider>["value"];
  decisions: RefObject<DecisionUndoBridge>;
  smart: SmartServicesLoader;
  children: ReactNode;
}) {
  const [cellHover] = useState(createCellHoverStore);
  return (
    <EscProvider value={esc}>
      <CellHoverContext value={cellHover}>
        <SharedSmartServicesContext value={smart}>
          <DecisionUndoContext value={decisions}>{children}</DecisionUndoContext>
        </SharedSmartServicesContext>
      </CellHoverContext>
    </EscProvider>
  );
}
