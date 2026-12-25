import { Toast, UndoButton } from "@parfocal/ui/components/undo-toast";
import type { ShownToast, UndoToaster } from "@parfocal/ui/lib/undo-toaster";
import { cn } from "@parfocal/ui/lib/utils";
import type * as React from "react";
import { useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";

type UndoToastHostProps = React.ComponentProps<"div"> & {
  toaster: UndoToaster;
};

const placeCheckMs = 200;

function PlacedToast({ shown, toaster }: { shown: ShownToast; toaster: UndoToaster }) {
  const ref = useRef<HTMLDivElement>(null);
  const [lift, setLift] = useState(0);
  const { freeBottom } = shown;
  useLayoutEffect(() => {
    if (freeBottom === undefined) return;
    const measure = () => {
      const box = ref.current?.getBoundingClientRect();
      if (box !== undefined) setLift((before) => Math.max(before, freeBottom(box)));
    };
    measure();
    const timer = setInterval(measure, placeCheckMs);
    return () => clearInterval(timer);
  }, [freeBottom]);
  return (
    <Toast ref={ref} className="pointer-events-auto self-end" style={{ marginBottom: lift }}>
      <span>{shown.message}</span>
      {shown.canUndo ? <UndoButton onClick={() => toaster.undo(shown.id)} /> : null}
    </Toast>
  );
}

function UndoToastHost({ toaster, className, ...props }: UndoToastHostProps) {
  const shown = useSyncExternalStore(toaster.subscribe, toaster.current, toaster.current);
  return (
    <div
      data-slot="undo-toast-host"
      className={cn(
        "pointer-events-none fixed inset-x-0 bottom-6 z-70 flex justify-center",
        className,
      )}
      {...props}
    >
      {shown === null ? null : (
        <>
          <span className="flex-1" />
          <PlacedToast key={shown.id} shown={shown} toaster={toaster} />
          <span className="flex-1" style={{ minWidth: shown.freeRight ?? 0 }} />
        </>
      )}
    </div>
  );
}

export { UndoToastHost, type UndoToastHostProps };
