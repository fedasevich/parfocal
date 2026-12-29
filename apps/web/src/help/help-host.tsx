import { Suspense } from "react";
import { lazyPart } from "../shell/lazy-part.ts";
import { useHelpOpen } from "./tour-state.ts";

const HelpDialog = lazyPart(async () => ({
  default: (await import("./help-dialog.tsx")).HelpDialog,
}));

export default function HelpHost() {
  const helpOpen = useHelpOpen();
  return helpOpen ? (
    <Suspense fallback={null}>
      <HelpDialog />
    </Suspense>
  ) : null;
}
