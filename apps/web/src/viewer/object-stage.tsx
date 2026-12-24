import type { ReviewObject } from "@parfocal/api-client";
import { useEffect, useMemo, useRef } from "react";
import { minimumVertices } from "../annotations/polygon-draft.ts";
import type { ViewerModule } from "./magnification-control.tsx";
import { copyOutline, startSketch } from "./outline-draft.ts";
import { SlideStage } from "./slide-stage.tsx";
import { outlineArea, placedObjects } from "./stage-geometry.ts";
import type { StageInspectorLink } from "./stage-inspector.tsx";
import { type OutlineWork, StageOutlineTools } from "./stage-outline-tools.tsx";
import { ringOfOutline } from "./stage-shape-edit.tsx";
import type { ViewerEngine } from "./viewer-engine.ts";
import { layoutChromeOf } from "./viewer-layout.ts";

const chrome = layoutChromeOf("object");

const overlayId = "object-layout";

export type StageOutline = {
  readonly id: string;
  readonly ring: readonly number[];
  readonly colour: readonly [number, number, number, number];
};

export type StageDraw = {
  readonly work: OutlineWork | null;
  readonly fromScratch: boolean;
  readonly source: readonly number[] | null;
  readonly onWork: (work: OutlineWork) => void;
  readonly onCommit: () => void;
  readonly onCancel: () => void;
};

const noOutlines: readonly StageOutline[] = [];

function ObjectDraw({
  engine,
  stage,
  object,
  original,
  draw,
}: {
  engine: ViewerEngine;
  stage: HTMLElement;
  object: string;
  original: readonly number[] | null | undefined;
  draw: StageDraw;
}) {
  const { work, fromScratch, source } = draw;
  const onWork = useRef(draw.onWork);
  onWork.current = draw.onWork;
  useEffect(() => {
    if (work !== null) return;
    const first = ringOfOutline(original);
    const outline = copyOutline(object, source === null ? first : ringOfOutline(source), first);
    const empty = outline.base.length < minimumVertices;
    onWork.current({ outline, sketch: fromScratch || empty ? startSketch(true) : null });
  }, [work, object, original, source, fromScratch]);
  if (work === null) return null;
  return (
    <StageOutlineTools
      engine={engine}
      stage={stage}
      work={work}
      onWork={draw.onWork}
      onCommit={draw.onCommit}
      onDiscard={draw.onCancel}
      onStep={() => undefined}
    />
  );
}

function ObjectFrame({
  engine,
  module,
  object,
  objectId,
  objectPending,
  claimHidden,
  outlines,
  stage,
  draw,
}: {
  engine: ViewerEngine;
  module: ViewerModule;
  object: ReviewObject | undefined;
  objectId: string;
  objectPending: boolean;
  claimHidden: boolean;
  outlines: readonly StageOutline[];
  stage: HTMLElement | null;
  draw: StageDraw | null;
}) {
  const outline = object?.outline;
  const id = object?.object;
  const framed = useMemo(
    () => [...(outline ?? []), ...outlines.flatMap((entry) => entry.ring)],
    [outline, outlines],
  );
  useEffect(() => {
    const area = outlineArea(framed);
    void (area === null ? engine.flyToFit() : engine.flyToArea(area));
  }, [engine, framed]);
  const drawing = useMemo(
    () => module.createObjectDrawing({ id: overlayId, host: engine }),
    [module, engine],
  );
  useEffect(() => () => drawing.clear(), [drawing]);
  const placed = useMemo(() => {
    const claim = object === undefined || claimHidden ? [] : placedObjects([object]);
    const kind = object?.kind === "cell" ? ("cell" as const) : ("region" as const);
    const drawn = outlines.map((entry) => ({
      id: entry.id,
      kind,
      ring: entry.ring,
      className: "other" as const,
      classColour: entry.colour,
      score: 1,
    }));
    return [...claim, ...drawn];
  }, [object, claimHidden, outlines]);
  useEffect(() => {
    drawing.setObjects(placed);
    drawing.setCurrent(id ?? null);
  }, [drawing, placed, id]);
  return (
    <>
      <div
        hidden
        data-testid="object-frame"
        data-object={id ?? ""}
        data-drawn={placed.length}
        data-outlines={outlines.length}
        data-drawing={draw === null ? "false" : "true"}
      />
      {draw !== null && stage !== null && !objectPending ? (
        <ObjectDraw
          engine={engine}
          stage={stage}
          object={objectId}
          original={claimHidden ? null : outline}
          draw={draw}
        />
      ) : null}
    </>
  );
}

export function ObjectStage({
  slideId,
  object,
  objectId,
  objectPending = false,
  claimHidden = false,
  outlines = noOutlines,
  draw = null,
  className = "",
}: {
  slideId: string;
  object: ReviewObject | undefined;
  objectId: string;
  objectPending?: boolean;
  claimHidden?: boolean;
  outlines?: readonly StageOutline[];
  draw?: StageDraw | null;
  className?: string;
}) {
  const inspector: StageInspectorLink = {
    tab: undefined,
    tabs: [],
    onTab: () => {},
    comments: null,
    extras: (session) => (
      <ObjectFrame
        engine={session.engine}
        module={session.module}
        object={object}
        objectId={objectId}
        objectPending={objectPending}
        claimHidden={claimHidden}
        outlines={outlines}
        stage={session.stage}
        draw={draw}
      />
    ),
  };
  return (
    <div
      data-testid="object-stage"
      data-layout="object"
      data-object={objectId}
      className={`relative flex min-h-0 min-w-0 flex-1 ${className}`}
    >
      <SlideStage
        key={slideId}
        slideId={slideId}
        workspace="look"
        readOnly
        inspector={inspector}
        bare={!chrome.rail}
        toolKeys={chrome.toolKeys}
      />
    </div>
  );
}
