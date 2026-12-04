export type AnalysisChoice = "none" | "sentinel-node" | "cell-review";

export type ClassChip = { key: number; name: string; colour: string };

export type TaxonomyOption = { id: string; name: string; classes: ClassChip[] };

export type NewProjectValues = {
  name: string;
  template: AnalysisChoice;
  taxonomy: string;
};

export type NewFolderValues = {
  name: string;
};

export const analysisChoices: { id: AnalysisChoice; title: string; text: string }[] = [
  {
    id: "sentinel-node",
    title: "Sentinel node staging",
    text: "Adds the staging card, the list of tumor areas and the measure step.",
  },
  {
    id: "cell-review",
    title: "Cell review",
    text: "Adds unsure zones and cell typing.",
  },
  {
    id: "none",
    title: "None",
    text: "Objects, layers, decisions and the opinion form only.",
  },
];

export const defaultTaxonomyFor = (template: AnalysisChoice): string =>
  template === "cell-review" ? "pannuke" : "sentinel-node";

export function projectProblem(values: NewProjectValues): string | null {
  return values.name.trim() === "" ? "Give the project a name." : null;
}

export function folderProblem(name: string): string | null {
  return name.trim() === "" ? "Give the folder a name." : null;
}
