import { type ComponentProps, type ReactNode, useState } from "react";
import { EscProvider } from "../keys/esc-owner.tsx";
import { CellHoverContext, createCellHoverStore } from "./cell-hover-store.ts";

export function StageProviders({
  esc,
  children,
}: {
  esc: ComponentProps<typeof EscProvider>["value"];
  children: ReactNode;
}) {
  const [cellHover] = useState(createCellHoverStore);
  return (
    <EscProvider value={esc}>
      <CellHoverContext value={cellHover}>{children}</CellHoverContext>
    </EscProvider>
  );
}
