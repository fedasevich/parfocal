import type { ReviewObject, ReviewTaskDetail } from "@parfocal/api-client";
import type { FindingsZone } from "@parfocal/ui/lib/findings-layout";
import { useMemo, useState } from "react";
import { asksAboutClaim } from "../screens/review/decision-style.ts";
import type { ReviewSession } from "../screens/review/review-data.ts";
import { retypedTo } from "../screens/review/type-bar.ts";
import { type CellZone, placesOfSample } from "../screens/viewer/zone-cells.ts";
import { outlineCentre } from "./stage-geometry.ts";

export type SampledPlace = FindingsZone & {
  firstOpen: string | undefined;
  rest: readonly ReviewObject[];
};

export type SampledPlaces = {
  zones: SampledPlace[];
  open: string | null;
  onOpen: (id: string) => void;
  reachedLeastSure: boolean;
};

export type ZoneRest = { readonly count: number; readonly onRest: (() => void) | undefined };

export function zoneRestOf(
  session: Pick<ReviewSession, "style">,
  places: Pick<SampledPlaces, "zones" | "open">,
  answersOn: boolean,
  agree: (cells: readonly ReviewObject[]) => void,
): ZoneRest | undefined {
  const zone = places.zones.find((item) => item.id === places.open);
  if (zone === undefined || !answersOn || !asksAboutClaim(session.style)) return undefined;
  const { rest } = zone;
  return { count: rest.length, onRest: rest.length === 0 ? undefined : () => agree(rest) };
}

export const samplesCells = (task: ReviewTaskDetail | undefined): boolean =>
  task !== undefined && [task.scope, ...task.scopes].some((scope) => scope.kind === "random-cells");

export function placesOf(cells: readonly ReviewObject[]): CellZone[] {
  const centres = new Map(
    cells.flatMap((cell) => {
      const centre = outlineCentre(cell.outline);
      return centre === null ? [] : [[cell.object, centre] as const];
    }),
  );
  return placesOfSample(cells, (object) => centres.get(object));
}

export function reachedPlace(
  zone: CellZone | undefined,
  open: string | null,
  current: string | null,
): boolean {
  if (zone === undefined) return false;
  return zone.id === open || zone.cells.some((cell) => cell.object === current);
}

export function useSampledPlaces(session: ReviewSession, current: string | null): SampledPlaces {
  const [open, setOpen] = useState<string | null>(null);
  const sampled = samplesCells(session.task);
  const cells = session.objects;
  const zones = useMemo(
    () => (sampled ? placesOf(cells.filter((item) => item.kind === "cell")) : []),
    [sampled, cells],
  );
  const decided = (object: string) => session.decisions.has(object);
  return {
    zones: zones.map((zone) => ({
      id: zone.id,
      name: zone.name,
      cells: zone.total.length,
      unsure: zone.cells.length,
      open: zone.cells.filter((cell) => !decided(cell.object)).length,
      certainty: zone.certainty,
      rest: zone.cells.filter((cell) => !decided(cell.object)),
      firstOpen: (zone.cells.find((cell) => !decided(cell.object)) ?? zone.cells[0])?.object,
    })),
    open,
    onOpen: setOpen,
    reachedLeastSure: reachedPlace(zones[0], open, current),
  };
}

export const studyMarks = (session: ReviewSession, places: SampledPlaces) => ({
  "data-retyped-immune": retypedTo("Immune", session.objects, session.classes, session.decisions),
  "data-decisions-ready": session.decisionsReady ?? session.ready,
  "data-answered-cells": session.objects.filter(
    (item) => item.kind === "cell" && session.decisions.has(item.object),
  ).length,
  "data-least-sure": places.reachedLeastSure ? "reached" : "",
});
