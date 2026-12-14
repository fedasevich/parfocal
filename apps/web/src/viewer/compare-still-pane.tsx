import {
  PaneHeader,
  PanePicker,
  type PaneSide,
  type PaneSlide,
} from "@parfocal/ui/components/viewer-tools";
import { type ReactNode, useRef } from "react";
import { type Camera, SlideStill } from "../screens/review/slide-still.tsx";
import { turnedHost } from "../screens/viewer-tools/compare-frame.ts";
import { paneName } from "../screens/viewer-tools/compare-layout.ts";
import type { TurnChange } from "../screens/viewer-tools/link-camera.ts";
import type { PaneBox } from "./compare-home.tsx";
import { PaneTurn } from "./pane-turn.tsx";
import { type StillDrawChoices, StillEngine, type StillObject } from "./still-engine.tsx";
import type { StillFrame } from "./still-frame.ts";
import type { RasterData } from "./viewer-engine.ts";
import { useWebglAvailable } from "./webgl.ts";

const plainSlide: StillDrawChoices = {
  draw: "outline",
  width: "normal",
  opacity: 1,
  colorBy: "class",
  cutoff: 0,
  confidence: "all",
};

const noClasses: ReadonlySet<string> = new Set();

export function CompareStillPane({
  side,
  slide,
  setId,
  camera,
  rotation,
  together,
  notice,
  setChooser = null,
  header = true,
  objects,
  density = null,
  picking,
  pickerSlides,
  onPicking,
  onPick,
  onCamera,
  onRotate,
  onFrame,
  onPointer,
  overlay,
}: {
  side: PaneSide;
  slide: PaneSlide & { id: string };
  setId?: string | undefined;
  camera: Camera | null;
  rotation: number;
  together: boolean;
  notice?: ReactNode;
  setChooser?: ReactNode;
  header?: boolean;
  objects: readonly StillObject[] | null;
  density?: RasterData | null;
  picking: boolean;
  pickerSlides: Parameters<typeof PanePicker>[0]["slides"];
  onPicking: (open: boolean) => void;
  onPick: (id: string) => void;
  onCamera: (camera: Camera | null) => void;
  onRotate: (shown: Camera, change: TurnChange) => void;
  onFrame: (frame: StillFrame | undefined) => void;
  onPointer: (camera: Camera, box: PaneBox, at: { x: number; y: number }) => void;
  overlay: (camera: Camera, box: PaneBox) => ReactNode;
}) {
  const webgl = useWebglAvailable();
  const name = paneName[side];
  const shown = useRef<{ camera: Camera | null; box: PaneBox }>({
    camera: null,
    box: { width: 0, height: 0 },
  });
  return (
    <section
      data-pane={header ? side : undefined}
      data-slot={header ? undefined : "turned-home"}
      data-set={setId}
      className="relative flex min-h-0 min-w-0 flex-1 overflow-hidden bg-canvas"
      aria-label={`${name[0]?.toUpperCase()}${name.slice(1)}: ${slide.name}`}
      onPointerMove={(event) => {
        const now = shown.current;
        if (now.camera === null) return;
        const rect = event.currentTarget.getBoundingClientRect();
        onPointer(now.camera, now.box, {
          x: event.clientX - rect.left,
          y: event.clientY - rect.top,
        });
      }}
    >
      <div className="absolute inset-0 flex">
        <SlideStill
          view={{ kind: "whole" }}
          rotation={rotation}
          backdrop={
            webgl
              ? ({ camera: drawn, size, onReady, onTiles }) => (
                  <div
                    data-testid="engine-turn"
                    data-rotation={rotation}
                    className="pointer-events-none absolute"
                    style={turnedHost(rotation, size)}
                  >
                    <StillEngine
                      key={slide.id}
                      slideId={slide.id}
                      camera={drawn}
                      objects={objects}
                      density={density}
                      choices={plainSlide}
                      hiddenClasses={noClasses}
                      onReady={(ready) => {
                        onReady(ready);
                        onFrame(ready?.frame);
                      }}
                      onTiles={onTiles}
                    />
                  </div>
                )
              : undefined
          }
          overlay={({ camera: drawn, size }) => {
            shown.current.camera = drawn;
            shown.current.box = size;
            return (
              <>
                {overlay(drawn, size)}
                <div className="absolute right-3 bottom-16 z-4">
                  <PaneTurn
                    side={side}
                    rotation={rotation}
                    together={together}
                    onTurn={(change) => onRotate(drawn, change)}
                  />
                </div>
              </>
            );
          }}
          camera={camera}
          onCameraChange={onCamera}
          regionDecisions={{}}
          bare
          minimap={false}
          hint={false}
        />
      </div>
      {header ? (
        <PaneHeader side={side} slide={slide} open={picking} onOpenChange={onPicking} />
      ) : null}
      {notice}
      {setChooser === null ? null : <div className="absolute top-12 left-3 z-4">{setChooser}</div>}
      {header && picking ? <PanePicker side={side} onPick={onPick} slides={pickerSlides} /> : null}
    </section>
  );
}
