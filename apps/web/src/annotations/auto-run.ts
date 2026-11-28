import type { RegionNucleus } from "../aiseg/region-pass.ts";
import { type AnnotationDocument, addRun, removeRun } from "./document.ts";
import { type ModelRun, runFromProposals } from "./runs.ts";
import type { RunId } from "./shapes.ts";

export const autoModel = "pathosam-ais";
export const autoSource = "auto-region";

export function autoRun(
  id: RunId,
  classKey: string | null,
  nuclei: readonly RegionNucleus[],
): ModelRun {
  return runFromProposals(
    { id, model: autoModel, label: "Auto region", source: autoSource, classKey },
    nuclei.map((nucleus) => ({ points: nucleus.ring, confidence: nucleus.score })),
  );
}

export function withAutoRun(
  doc: AnnotationDocument,
  id: RunId,
  classKey: string | null,
  nuclei: readonly RegionNucleus[],
): AnnotationDocument {
  if (nuclei.length === 0) return doc.runs.has(id) ? removeRun(doc, id) : doc;
  return addRun(doc, autoRun(id, classKey, nuclei));
}
