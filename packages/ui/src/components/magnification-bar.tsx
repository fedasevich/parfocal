import { useLingui } from "@lingui/react/macro";
import { BrightnessPopover, type SlideLook } from "@parfocal/ui/components/brightness-popover";
import { keyText } from "@parfocal/ui/lib/key-text";
import {
  type BarSignals,
  calmBar,
  formatMagnification,
  formatReadout,
  formatScreenScale,
  isBarOpen,
  type MagnificationLabel,
  type MagnificationPreset,
  magnificationPresets,
  msUntilFold,
  nearestMagnificationPreset,
  nearestRelativeZoom,
  relativeZoomPresets,
} from "@parfocal/ui/lib/magnification-bar";
import { cn } from "@parfocal/ui/lib/utils";
import * as React from "react";

type MagnificationBarProps = Omit<React.ComponentProps<"div">, "onChange"> & {
  magnification: number;
  scaleLabel?: string;
  scalePx?: number;
  micronsPerPixel?: number;
  relative?: boolean;
  digital?: boolean;
  labelAs?: MagnificationLabel;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  altHeld?: boolean;
  zoomStamp?: number;
  onPreset?: (preset: MagnificationPreset) => void;
  look?: SlideLook;
};

const nearestPreset = nearestMagnificationPreset;
const closeToPreset = 0.1;

const presetDropClasses = [
  "@max-[470px]:hidden",
  "@max-[410px]:hidden",
  "@max-[370px]:hidden",
  "@max-[260px]:hidden",
  "@max-[230px]:hidden",
  "@max-[200px]:hidden",
];

const slide =
  "flex shrink-0 items-center gap-2.5 overflow-hidden whitespace-nowrap motion-safe:transition-[max-width,opacity,margin] motion-safe:duration-(--motion-slow) motion-safe:ease-out";

function useBarSignals(
  {
    altHeld = false,
    zoomStamp,
    open,
  }: Pick<MagnificationBarProps, "altHeld" | "zoomStamp" | "open">,
  onOpenChange: ((open: boolean) => void) | undefined,
) {
  const [signals, setSignals] = React.useState<BarSignals>(calmBar);
  const [now, setNow] = React.useState(0);
  const seenStamp = React.useRef(zoomStamp);

  React.useEffect(() => {
    if (zoomStamp === seenStamp.current) return;
    seenStamp.current = zoomStamp;
    if (zoomStamp === undefined) return;
    const at = performance.now();
    setNow(at);
    setSignals((previous) => ({ ...previous, zoomedAt: at }));
  }, [zoomStamp]);

  const effective: BarSignals = { ...signals, altHeld };
  const remaining = msUntilFold(effective, now);
  React.useEffect(() => {
    if (remaining === null) return;
    const timer = setTimeout(() => setNow(performance.now()), remaining + 1);
    return () => clearTimeout(timer);
  }, [remaining]);

  const computed = isBarOpen(effective, now);
  const shown = open ?? computed;
  const reported = React.useRef(shown);
  React.useEffect(() => {
    if (reported.current === shown) return;
    reported.current = shown;
    onOpenChange?.(shown);
  }, [shown, onOpenChange]);

  const patch = (change: Partial<BarSignals>) =>
    setSignals((previous) => ({ ...previous, ...change }));
  return { shown, patch };
}

function MagnificationBar({
  magnification,
  scaleLabel = "",
  scalePx = 0,
  micronsPerPixel = 0,
  relative = false,
  digital = false,
  labelAs = "objective",
  open,
  onOpenChange,
  altHeld,
  zoomStamp,
  onPreset,
  look,
  className,
  onPointerEnter,
  onPointerLeave,
  onFocus,
  onBlur,
  tabIndex = 0,
  ...props
}: MagnificationBarProps) {
  const { t } = useLingui();

  const { shown, patch } = useBarSignals(
    {
      ...(altHeld === undefined ? {} : { altHeld }),
      ...(zoomStamp === undefined ? {} : { zoomStamp }),
      ...(open === undefined ? {} : { open }),
    },
    onOpenChange,
  );
  const presets: readonly number[] = relative ? relativeZoomPresets : magnificationPresets;
  const near = relative ? nearestRelativeZoom(magnification) : nearestPreset(magnification);
  const atPreset = Math.abs(Math.log(magnification / near)) < closeToPreset;
  const labelPreset = (preset: number) =>
    relative ? formatScreenScale(preset) : formatMagnification(preset, labelAs);
  const current = relative
    ? formatScreenScale(magnification)
    : labelAs === "microns-per-pixel"
      ? `${micronsPerPixel.toFixed(2)} µm/px`
      : formatMagnification(magnification, labelAs);
  const brightnessChanged =
    look !== undefined && (look.brightness !== 100 || look.contrast !== 100);
  const showBrightness = shown || brightnessChanged;
  return (
    <div
      data-slot="magnification-bar-host"
      className="pointer-events-none @container flex w-full justify-center"
    >
      <div
        data-slot="magnification-bar"
        data-theme="dark"
        data-open={shown || undefined}
        role="toolbar"
        tabIndex={tabIndex}
        data-relative={relative || undefined}
        title={
          relative
            ? t`This slide has no pixel size, so this is screen pixels per slide pixel`
            : undefined
        }
        aria-label={
          relative
            ? keyText(t`Zoom ${current}, no pixel size. Hover or ⌥1 to ⌥6 for the steps`)
            : keyText(
                t`Magnification ${current}, scale ${scaleLabel}. Hover or ⌥1 to ⌥6 for the presets`,
              )
        }
        className={cn(
          "pointer-events-auto inline-flex min-h-9 max-w-full items-center rounded-[10px] border border-line bg-chrome py-1 pr-2.5 whitespace-nowrap text-fg shadow-pop outline-none focus-visible:ring-2 focus-visible:ring-accent motion-safe:transition-[padding] motion-safe:duration-(--motion-slow)",
          shown ? "pl-1.5" : "pl-2.5",
          className,
        )}
        onPointerEnter={(event) => {
          patch({ hover: true });
          onPointerEnter?.(event);
        }}
        onPointerLeave={(event) => {
          patch({ hover: false });
          onPointerLeave?.(event);
        }}
        onFocus={(event) => {
          patch({ focus: true });
          onFocus?.(event);
        }}
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget)) patch({ focus: false });
          onBlur?.(event);
        }}
        {...props}
      >
        <span
          data-part="presets"
          inert={!shown}
          className={cn(
            slide,
            brightnessChanged ? "@max-[300px]:hidden" : "@max-[200px]:hidden",
            shown ? "max-w-[340px] opacity-100" : "max-w-0 opacity-0",
          )}
        >
          <span className="flex items-center gap-0.5">
            {presets.map((preset, index) => (
              <button
                key={preset}
                type="button"
                title={keyText(`⌥${index + 1}`)}
                aria-pressed={atPreset && preset === near}
                onClick={() => onPreset?.(preset as MagnificationPreset)}
                className={cn(
                  "cursor-pointer rounded-md border-0 bg-transparent px-1.5 py-1 font-mono text-caption text-fg-dim hover:text-fg aria-pressed:bg-accent-soft aria-pressed:text-fg",
                  presetDropClasses[index],
                )}
              >
                {labelPreset(preset)}
              </button>
            ))}
          </span>
          <span aria-hidden="true" className="mr-2.5 h-6 w-px shrink-0 bg-line" />
        </span>
        <span
          data-part="current"
          className={cn(
            "shrink-0 overflow-hidden font-mono text-caption font-semibold motion-safe:transition-[max-width,opacity,margin] motion-safe:duration-(--motion-slow)",
            shown ? "mr-0 max-w-0 opacity-0" : "mr-2.5 max-w-[90px] opacity-100",
          )}
        >
          {current}
        </span>
        {relative ? null : (
          <span data-part="scale" className="inline-flex flex-col items-start gap-0.5">
            <i
              aria-hidden="true"
              className="block h-1.25 border-x-2 border-b-2 border-fg"
              style={{ width: scalePx }}
            />
            <span className="font-mono text-label leading-none text-fg-dim">{scaleLabel}</span>
          </span>
        )}
        {relative ? null : (
          <span
            data-part="readout"
            inert={!shown}
            className={cn(
              slide,
              "@max-[640px]:hidden",
              shown ? "max-w-[200px] opacity-100" : "max-w-0 opacity-0",
            )}
          >
            <span aria-hidden="true" className="ml-2.5 h-6 w-px shrink-0 bg-line" />
            <span className="font-mono text-label text-fg-faint">
              {formatReadout(magnification, digital, micronsPerPixel)}
            </span>
          </span>
        )}
        {look ? (
          <span
            data-part="brightness"
            inert={!showBrightness}
            className={cn(
              slide,
              "[&>button]:h-7",
              brightnessChanged ? "@max-[200px]:hidden" : "@max-[340px]:hidden",
              showBrightness ? "max-w-[190px] opacity-100" : "max-w-0 opacity-0",
            )}
          >
            <span aria-hidden="true" className="ml-2.5 h-6 w-px shrink-0 bg-line" />
            <BrightnessPopover
              look={look}
              onOpenChange={(popoverOpen) => patch({ brightnessOpen: popoverOpen })}
            />
          </span>
        ) : null}
      </div>
    </div>
  );
}

export { MagnificationBar, type MagnificationBarProps, nearestPreset };
