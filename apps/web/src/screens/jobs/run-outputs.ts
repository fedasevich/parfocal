import type {
  EstimateGap,
  ModelOutput,
  ModelReference,
  ModelRunDraft,
  ProjectModel,
  RunScope,
} from "@parfocal/api-client";
import type { Blocker } from "@parfocal/ui/components/before-you-list";
import { runBlockers, servedModels } from "./run-model-parts.ts";

export type OutputPicks = { tumor: boolean; outlines: boolean; types: boolean };

export type OutputChoice = keyof OutputPicks;

export type CellArea = "tumor-areas" | "slide";

export const areaZone = "Where to find cells";

const tumorAreaModels = new Set(["pathosam-hovernext"]);

export const takesTumorAreas = (model: ProjectModel | undefined) =>
  model !== undefined && model.host !== "lab" && tumorAreaModels.has(model.name);

const cellScope = (area: CellArea): RunScope =>
  area === "tumor-areas" ? { kind: "selection", tumor_areas: {} } : { kind: "slide" };

export function outputsOf(model: ProjectModel): ModelOutput[] {
  if (model.outputs?.length) return model.outputs.map((item) => item.output);
  return [
    ...(model.makes.includes("regions") || model.makes.includes("heatmap")
      ? (["tumor-regions"] as const)
      : []),
    ...(model.makes.includes("cells") ? (["cell-outlines"] as const) : []),
  ];
}

const making = (models: ProjectModel[], output: ModelOutput) =>
  servedModels(models).filter((model) => outputsOf(model).includes(output));

export const tumorModels = (models: ProjectModel[]) => making(models, "tumor-regions");

export const cellModels = (models: ProjectModel[]) => making(models, "cell-outlines");

export const typesCells = (model: ProjectModel | undefined) =>
  model !== undefined && outputsOf(model).includes("cell-types");

export function startingPicks(model: ProjectModel | undefined): OutputPicks {
  if (model === undefined) return { tumor: false, outlines: true, types: true };
  const outputs = outputsOf(model);
  return {
    tumor: outputs.includes("tumor-regions"),
    outlines: outputs.includes("cell-outlines"),
    types: outputs.includes("cell-types"),
  };
}

export function startingFor(
  candidates: ProjectModel[],
  initial: ProjectModel | undefined,
): string | null {
  const chosen = candidates.find((model) => model.id === initial?.id) ?? candidates[0];
  return chosen?.id ?? null;
}

export function toggled(picks: OutputPicks, choice: OutputChoice, on: boolean): OutputPicks {
  if (choice === "types") return { ...picks, types: on, outlines: on || picks.outlines };
  if (choice === "outlines") return { ...picks, outlines: on, types: on && picks.types };
  return { ...picks, tumor: on };
}

const suitsLines: Record<string, Partial<Record<ModelOutput, string>>> = {
  "camelyon-tumor": {
    "tumor-regions": "Finds tumor in lymph node slides, not tried on other tissue",
  },
  "pathosam-hovernext": {
    "cell-outlines": "Best quality, outlines and types every nucleus",
  },
  instanseg: {
    "cell-outlines": "Fast, outlines only, no types",
  },
  hovernet: {
    "cell-outlines": "Outlines and types cells, not tried on our slides yet",
  },
};

export function suitsText(model: ProjectModel | undefined, output: ModelOutput): string {
  if (model === undefined) return "";
  if (model.host === "lab") return model.description;
  return suitsLines[model.name]?.[output] ?? model.description;
}

const reference = (model: ProjectModel): ModelReference => ({
  name: model.name,
  version: model.version,
});

export type PlannedRun = { model: ProjectModel; what: string; draft: ModelRunDraft };

export function plannedRuns(
  slideIds: string[],
  picks: OutputPicks,
  tumor: ProjectModel | undefined,
  cells: ProjectModel | undefined,
  area: CellArea = "slide",
): PlannedRun[] {
  const draft = (
    parameters: ModelRunDraft["parameters"],
    scope: RunScope = { kind: "slide" },
  ): ModelRunDraft => ({
    slide_ids: slideIds,
    scope,
    parameters,
  });
  const typed = picks.types && typesCells(cells);
  return [
    ...(picks.tumor && tumor
      ? [{ model: tumor, what: "Tumor regions", draft: draft({ detector: reference(tumor) }) }]
      : []),
    ...(picks.outlines && cells
      ? [
          {
            model: cells,
            what: typed ? "Cell outlines and types" : "Cell outlines",
            draft: draft(
              {
                detector: reference(cells),
                typer: typed ? reference(cells) : null,
              },
              cellScope(takesTumorAreas(cells) ? area : "slide"),
            ),
          },
        ]
      : []),
  ];
}

export function outputBlockers(
  pickedCount: number,
  picks: OutputPicks,
  tumor: ProjectModel | undefined,
  cells: ProjectModel | undefined,
): Blocker[] {
  if (!picks.tumor && !picks.outlines) {
    return [
      ...runBlockers(pickedCount, cells ?? tumor).filter((item) => item.id === "slides"),
      { id: "outputs", text: "Pick what to make.", goTo: "What to make" },
    ];
  }
  const chosen = [...(picks.tumor ? [tumor] : []), ...(picks.outlines ? [cells] : [])];
  const seen = new Set<string>();
  return chosen
    .flatMap((model) => runBlockers(pickedCount, model))
    .filter((item) => {
      const key = typeof item.text === "string" ? `${item.id}:${item.text}` : item.id;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .map((item, index) => ({
      ...item,
      id: `${item.id}-${index}`,
      goTo: item.goTo === "Model" ? "What to make" : item.goTo,
    }));
}

export function areaBlockers(
  area: CellArea,
  picks: OutputPicks,
  gaps: readonly (EstimateGap | null | undefined)[],
): Blocker[] {
  if (area !== "tumor-areas" || !picks.outlines) return [];
  const text = picks.tumor
    ? "Tumor areas come from a finished tumor map. Make tumor regions first and cells after, or find cells on the whole slide."
    : gaps.includes("no-tumor-map")
      ? "A picked slide has no tumor areas yet, because it has no finished tumor map. Make tumor regions first, draw an area on the slide and find cells there, or find cells on the whole slide."
      : gaps.includes("no-tumor-area")
        ? "A picked slide has no tumor areas, because its tumor map flags none. Draw an area on the slide and find cells there, find cells on the whole slide, or leave that slide out."
        : null;
  return text ? [{ id: "area", text, goTo: areaZone }] : [];
}
