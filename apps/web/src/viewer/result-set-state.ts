import type { ResultSet } from "@parfocal/api-client";

export type ResultSetStates = {
  readonly importing: readonly string[];
  readonly failed: readonly string[];
};

const nameOf = (set: Pick<ResultSet, "name" | "model_version">) =>
  set.model_version ? `${set.name} ${set.model_version}` : set.name;

export function resultSetStates(
  sets: readonly Pick<ResultSet, "name" | "model_version" | "status">[],
): ResultSetStates | null {
  const importing = sets.filter((set) => set.status === "importing").map(nameOf);
  const failed = sets.filter((set) => set.status === "failed").map(nameOf);
  return importing.length === 0 && failed.length === 0 ? null : { importing, failed };
}

export function shownByDefault(chosenId: string | undefined, id: string): boolean {
  return chosenId === undefined || chosenId === id;
}

export function chosenAmong(
  sets: readonly Pick<ResultSet, "id">[],
  chosenId: string | undefined,
): string | undefined {
  return sets.some((set) => set.id === chosenId) ? chosenId : undefined;
}

export function otherSetOf(
  sets: readonly Pick<ResultSet, "id" | "status" | "region_count">[],
  id: string,
): string | undefined {
  const others = sets.filter((set) => set.id !== id && set.status === "ready");
  return (others.find((set) => set.region_count > 0) ?? others[0])?.id;
}

export function setsOfTask<T extends Pick<ResultSet, "id">>(
  sets: readonly T[],
  taskSetId: string | null | undefined,
): readonly T[] {
  return taskSetId ? sets.filter((set) => set.id === taskSetId) : sets;
}

export function resultSetOnScreen(
  sets: readonly Pick<ResultSet, "id" | "status" | "region_count">[],
  chosenId: string | undefined,
  shownIds?: readonly string[],
): string | undefined {
  const ready = sets.filter((set) => set.status === "ready");
  const chosen = chosenAmong(ready, chosenId);
  if (chosen !== undefined) return chosen;
  const shown = ready.filter((set) => shownIds?.includes(set.id));
  if (shown.length === 1) return shown[0]?.id;
  return (ready.find((set) => set.region_count > 0) ?? ready[0])?.id;
}

export function drawableSets(sets: readonly ResultSet[], inTask: boolean) {
  return sets.filter(
    (set) =>
      set.status === "ready" && ((set.cell_count ?? 0) > 0 || (!inTask && set.region_count > 0)),
  );
}
