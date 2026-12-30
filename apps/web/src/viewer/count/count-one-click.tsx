import { useCallback, useEffect, useRef, useState } from "react";
import { useSharedSmartServices } from "../../aiseg/shared-smart-services.ts";
import type { SmartOpenRequest } from "../../aiseg/smart-services.ts";
import {
  type AnnotationDocument,
  createDocument,
  openPieces,
  pieceKey,
} from "../../annotations/document.ts";
import { SmartLayer } from "../../annotations/smart-layer.tsx";
import { useSavedOutlineTier } from "../../shell/outline-tier-setting.ts";
import type { ViewerEngine } from "../viewer-engine.ts";
import type { CountToolset } from "./use-count-tools.ts";

function lastPiece(doc: AnnotationDocument): readonly number[] | null {
  for (const run of [...doc.runs.values()].reverse()) {
    const piece = openPieces(doc, run.id).at(-1);
    if (piece === undefined) continue;
    const from = (run.startIndices[piece] ?? 0) * 2;
    const to = run.startIndices[piece + 1];
    return Array.from(run.positions.subarray(from, to === undefined ? undefined : to * 2));
  }
  return null;
}

function withNothingOpen(doc: AnnotationDocument): AnnotationDocument {
  const keys = [...doc.runs.keys()].flatMap((run) =>
    openPieces(doc, run).map((piece) => pieceKey(run, piece)),
  );
  return keys.length === 0 ? doc : { ...doc, dismissed: new Set([...doc.dismissed, ...keys]) };
}

export function CountOneClick({
  engine,
  stage,
  slideId,
  open,
  tools,
}: {
  engine: ViewerEngine;
  stage: HTMLElement;
  slideId: string;
  open: () => Promise<SmartOpenRequest>;
  tools: CountToolset;
}) {
  const loader = useSharedSmartServices();
  const [tier, setTier] = useSavedOutlineTier();
  const [doc, setDoc] = useState(createDocument);
  const latest = useRef(doc);
  const now = useRef(tools);
  now.current = tools;
  const write = useCallback((next: AnnotationDocument) => {
    latest.current = next;
    setDoc(next);
  }, []);
  const settle = useCallback(() => {
    const next = withNothingOpen(latest.current);
    if (next !== latest.current) write(next);
  }, [write]);
  const change = useCallback(
    (next: AnnotationDocument) => {
      write(next);
      const ring = lastPiece(next);
      if (ring !== null && !now.current.offer(ring)) settle();
    },
    [write, settle],
  );
  const { asked } = tools;
  const active = tools.tool === "count-click";
  useEffect(() => {
    if (asked === null || !active) settle();
  }, [asked, active, settle]);
  if (loader === null) return null;
  return (
    <SmartLayer
      engine={engine}
      stage={stage}
      slideId={slideId}
      active={active}
      document={doc}
      latestDocument={() => latest.current}
      activeClass={null}
      loader={loader}
      openRequest={open}
      tier={tier}
      onTierChange={setTier}
      onDocumentChange={change}
    />
  );
}
