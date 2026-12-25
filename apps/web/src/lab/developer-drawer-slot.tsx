import { Suspense } from "react";
import { lazyPart } from "../shell/lazy-part.ts";
import { useDeveloperDrawer } from "./developer-drawer-state.ts";

const DeveloperViewerDrawer = lazyPart(
  () => import("../screens/developer/developer-viewer-drawer.tsx"),
);

export function DeveloperDrawerSlot() {
  const { open } = useDeveloperDrawer();
  if (!open) return null;
  return (
    <Suspense fallback={null}>
      <DeveloperViewerDrawer />
    </Suspense>
  );
}
