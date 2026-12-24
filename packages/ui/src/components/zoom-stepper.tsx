import { useLingui } from "@lingui/react/macro";
import { IconButton } from "@parfocal/ui/components/icon-button";
import { cn } from "@parfocal/ui/lib/utils";
import type * as React from "react";

type ZoomStepperProps = Omit<React.ComponentProps<"fieldset">, "children"> & {
  readout: React.ReactNode;
  readoutProps?: React.ComponentProps<"span"> & Record<`data-${string}`, unknown>;
  onZoomOut: () => void;
  onZoomIn: () => void;
};

function ZoomStepper({
  readout,
  readoutProps,
  onZoomOut,
  onZoomIn,
  className,
  ...props
}: ZoomStepperProps) {
  const { t } = useLingui();
  return (
    <fieldset
      data-slot="zoom-stepper"
      aria-label={t`Zoom`}
      className={cn(
        "m-0 flex h-10 min-w-0 items-center gap-1 rounded-ctl border border-line-strong bg-chrome px-1 py-0 text-fg",
        className,
      )}
      {...props}
    >
      <IconButton
        icon="minus"
        label={t`Zoom out`}
        title={t`Zoom out (−)`}
        size="sm"
        onClick={onZoomOut}
      />
      <span
        {...readoutProps}
        className={cn(
          "min-w-10 text-center text-body-sm font-medium tabular-nums",
          readoutProps?.className,
        )}
      >
        {readout}
      </span>
      <IconButton
        icon="plus"
        label={t`Zoom in`}
        title={t`Zoom in (+)`}
        size="sm"
        onClick={onZoomIn}
      />
    </fieldset>
  );
}

export { ZoomStepper, type ZoomStepperProps };
