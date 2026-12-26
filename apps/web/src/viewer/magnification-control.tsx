import type { SlideLook } from "@parfocal/ui/components/brightness-popover";
import { MagnificationBar } from "@parfocal/ui/components/magnification-bar";
import type { MagnificationLabel } from "@parfocal/ui/lib/magnification-bar";
import {
  type CSSProperties,
  type RefObject,
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { useBindings } from "../keys/personal-keys.ts";
import { useHotkeys } from "../keys/use-hotkeys.ts";
import { jumpToScreenScale } from "./jump-to-zoom.ts";
import type { loadViewerEngine } from "./load-engine.ts";
import { brightnessAfterKey, brightnessKeyIds } from "./slide-brightness.ts";
import { contrastAfterKey, contrastKeyIds } from "./slide-contrast.ts";
import { useStageBlocks } from "./stage-minimap.tsx";
import type { ViewerEngine } from "./viewer-engine.ts";

export type ViewerModule = Awaited<ReturnType<typeof loadViewerEngine>>;

type MagnificationControlProps = {
  engine: ViewerEngine;
  units: Pick<
    ViewerModule,
    "effectiveMagnification" | "magnificationReadout" | "micronsPerScreenPixel" | "scaleBar"
  >;
  look: SlideLook;
  onOpenChange?: (open: boolean) => void;
  labelAs?: MagnificationLabel;
  scaleMaxPx?: number;
};

const lookKeyIds = [...brightnessKeyIds, ...contrastKeyIds];

function useAltDigitHeld(): boolean {
  const [held, setHeld] = useState(false);
  useEffect(() => {
    const down = (event: KeyboardEvent) => {
      if (event.altKey && /^Digit[1-6]$/.test(event.code)) setHeld(true);
    };
    const up = (event: KeyboardEvent) => {
      if (event.key === "Alt" || /^Digit[1-6]$/.test(event.code)) setHeld(false);
    };
    const release = () => setHeld(false);
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", release);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", release);
    };
  }, []);
  return held;
}

export function MagnificationControl({
  engine,
  units,
  look,
  onOpenChange,
  labelAs = "objective",
  scaleMaxPx = 96,
}: MagnificationControlProps) {
  const camera = useSyncExternalStore(engine.subscribeCamera, engine.getCamera);
  const altHeld = useAltDigitHeld();
  const [zoomStamp, setZoomStamp] = useState(0);
  const lastZoom = useRef(camera.zoom);
  useEffect(() => {
    if (lastZoom.current === camera.zoom) return;
    lastZoom.current = camera.zoom;
    setZoomStamp((stamp) => stamp + 1);
  }, [camera.zoom]);

  const bindings = useBindings(["viewer"], lookKeyIds);
  const jumpTo = useCallback(
    (preset: number) => {
      if (engine.getSlide()?.micronsPerPixel == null) jumpToScreenScale(engine, preset);
      else engine.zoomToMagnification(preset);
    },
    [engine],
  );
  const onFire = useCallback(
    ({ action, phase }: { action: string; phase: string }) => {
      if (phase !== "press") return;
      const { brightness, contrast, locked } = look;
      const nextBrightness = brightnessAfterKey(action, brightness);
      const nextContrast = contrastAfterKey(action, contrast);
      if (nextBrightness !== brightness && !locked?.brightness) {
        look.onBrightnessChange(nextBrightness);
      }
      if (nextContrast !== contrast && !locked?.contrast) look.onContrastChange(nextContrast);
    },
    [look],
  );
  useHotkeys(bindings, onFire);

  const spacing = engine.getSlide()?.micronsPerPixel ?? null;
  const magnification = units.effectiveMagnification(camera.zoom, spacing);
  if (spacing === null && engine.getSlide() !== null) {
    return (
      <MagnificationBar
        data-testid="magnification-bar"
        relative
        magnification={2 ** camera.zoom}
        zoomStamp={zoomStamp}
        altHeld={altHeld}
        onPreset={jumpTo}
        look={look}
        {...(onOpenChange ? { onOpenChange } : {})}
      />
    );
  }
  const bar = units.scaleBar({
    zoom: camera.zoom,
    micronsPerPixel: spacing,
    maxWidthPx: scaleMaxPx,
  });
  if (spacing === null || magnification === null || bar === null) return null;
  const readout = units.magnificationReadout(camera.zoom, spacing);
  return (
    <MagnificationBar
      data-testid="magnification-bar"
      magnification={magnification}
      scaleLabel={bar.label}
      scalePx={bar.widthPx}
      micronsPerPixel={units.micronsPerScreenPixel(camera.zoom, spacing) ?? spacing}
      digital={readout.digital}
      labelAs={labelAs}
      altHeld={altHeld}
      zoomStamp={zoomStamp}
      onPreset={jumpTo}
      look={look}
      {...(onOpenChange ? { onOpenChange } : {})}
    />
  );
}

const sideButtons = '[data-testid="whole-slide-button"]';

const chipMinPx = 260;
const besideScalePx = 76;

function useWidth(frame: RefObject<HTMLElement | null>): number {
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const node = frame.current;
    if (node === null) return;
    const measure = () => setWidth(node.clientWidth);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, [frame]);
  return width;
}

export function StageMagnification(props: MagnificationControlProps) {
  const frame = useRef<HTMLDivElement>(null);
  const beside = useStageBlocks(frame, sideButtons);
  const width = useWidth(frame);
  const room = Math.max(0, ...beside.map(([x, , width]) => x + width + 8));
  const squeezed = room > 0 && width > 0 && width - 2 * room < chipMinPx;
  return (
    <div
      ref={frame}
      data-slot="stage-magnification"
      data-squeezed={squeezed || undefined}
      className={`pointer-events-none absolute inset-x-4 px-(--bar-room) ${squeezed ? "bottom-16" : "bottom-3"}`}
      style={room > 0 && !squeezed ? ({ "--bar-room": `${room}px` } as CSSProperties) : undefined}
    >
      <MagnificationControl
        {...props}
        scaleMaxPx={width > 0 ? Math.min(96, Math.max(24, width - 32 - besideScalePx)) : 96}
      />
    </div>
  );
}
