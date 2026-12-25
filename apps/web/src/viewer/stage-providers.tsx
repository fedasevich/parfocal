import { type ComponentProps, type ReactNode, type RefObject, useState } from "react";
import { EscProvider } from "../keys/esc-owner.tsx";
import { CellHoverContext, createCellHoverStore } from "./cell-hover-store.ts";
import { type DecisionUndoBridge, DecisionUndoContext } from "./use-decision-undo.ts";

export function StageProviders({
  esc,
  decisions,
  children,
}: {
  esc: ComponentProps<typeof EscProvider>["value"];
  decisions: RefObject<DecisionUndoBridge>;
  children: ReactNode;
}) {
  const [cellHover] = useState(createCellHoverStore);
  return (
    <EscProvider value={esc}>
      <CellHoverContext value={cellHover}>
        <DecisionUndoContext value={decisions}>{children}</DecisionUndoContext>
      </CellHoverContext>
    </EscProvider>
  );
}
