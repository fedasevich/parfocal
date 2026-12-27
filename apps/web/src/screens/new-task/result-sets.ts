import type { ResultSet } from "@parfocal/api-client";
import { textFor } from "@parfocal/api-client";
import { drawnSource, type ResultSetChoice, type ScopeKind, shortDate } from "./model.ts";

const resultSetKeys = ["cam", "sam"] as const;

const groupKeyOf = (set: ResultSet) =>
  [set.name, set.model_version ?? "", set.source, set.source_file ?? ""].join("|");

export const namedWithVersion = (name: string, version: string) =>
  version === "" || name.includes(version) ? name.trim() : `${name} ${version}`.trim();

const detailOfSet = (set: ResultSet) =>
  set.source === "import"
    ? `Imported ${shortDate(set.produced_at ?? set.created_at)} from ${set.source_file ?? "a file"}`
    : `Run here ${shortDate(set.produced_at ?? set.created_at)}`;

export type GroupedResultSets = {
  choices: ResultSetChoice[];
  groupOf: Map<string, string>;
};

export function groupResultSets(sets: readonly ResultSet[]): GroupedResultSets {
  const members = new Map<string, ResultSet[]>();
  for (const set of sets.filter((candidate) => candidate.status === "ready")) {
    const key = groupKeyOf(set);
    members.set(key, [...(members.get(key) ?? []), set]);
  }
  const groupOf = new Map<string, string>();
  const choices = [...members.values()].map((group, index): ResultSetChoice => {
    const first = group[0] as ResultSet;
    for (const set of group) groupOf.set(set.id, first.id);
    const brand = first.name.split(" ")[0] ?? first.name;
    const version = first.model_version ?? "";
    return {
      id: first.id,
      key: resultSetKeys[index] ?? "sam",
      label: namedWithVersion(first.name, version),
      short: namedWithVersion(brand, version),
      detail: detailOfSet(first),
      details: Object.fromEntries(group.map((set) => [set.id, detailOfSet(set)])),
      slideSets: Object.fromEntries(group.map((set) => [set.slide_id, set.id])),
      cellSlides: group.filter((set) => set.cell_count > 0).map((set) => set.slide_id),
      objects: {
        regions: group.some((set) => set.region_count > 0),
        cells: group.some((set) => set.cell_count > 0),
        zones: group.some((set) => set.zone_count > 0),
      },
    };
  });
  return { choices, groupOf };
}

export { drawnSource };

export const isDrawn = (id: string) => id === drawnSource;

export const drawnTaskName = "Review of drawn outlines";

export const questionLabel = (label: string, drawn: boolean) => textFor(label, drawn);

export function drawnChoice(slideCount: number): ResultSetChoice {
  return {
    id: drawnSource,
    key: "rev",
    label: "Drawn and Smart select outlines",
    short: "drawn outlines",
    detail: `Outlines people drew by hand or with Smart select on ${slideCount === 1 ? "1 slide" : `${slideCount} slides`}`,
    slideSets: {},
    objects: { regions: true, cells: false, zones: false },
  };
}

const needs: Record<ScopeKind, keyof ResultSetChoice["objects"] | null> = {
  regions: "regions",
  cells: "cells",
  low: "cells",
  unsure: "zones",
  roi: null,
};

const asked = (scope: readonly ScopeKind[]) => scope.filter((kind) => needs[kind] !== null);

export function missingObjects(scope: readonly ScopeKind[], objects: ResultSetChoice["objects"]) {
  return asked(scope).filter((kind) => {
    const need = needs[kind];
    return need !== null && !objects[need];
  }).length;
}

const fits = (scope: readonly ScopeKind[], objects: ResultSetChoice["objects"]) =>
  asked(scope).length === 0 || missingObjects(scope, objects) < asked(scope).length;

export function templateFor<
  T extends { id: string; retired: boolean; preset: { scope: ScopeKind[] } },
>(templates: readonly T[], preferredId: string, objects: ResultSetChoice["objects"]): string {
  const usable = templates.filter((template) => !template.retired);
  const preferred = usable.find((template) => template.id === preferredId);
  if (preferred && fits(preferred.preset.scope, objects)) return preferred.id;
  const fitting = usable
    .filter((template) => fits(template.preset.scope, objects))
    .sort(
      (a, b) => missingObjects(a.preset.scope, objects) - missingObjects(b.preset.scope, objects),
    );
  return fitting[0]?.id ?? preferredId;
}
