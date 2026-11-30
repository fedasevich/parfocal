import type { PaneSide } from "@parfocal/ui/components/viewer-tools";

export type PaneSet = { readonly slideId: string; readonly setId: string | undefined };

const noSet = "none";

export const setChoiceValue = (choice: PaneSet): string =>
  `${choice.slideId}|${choice.setId ?? noSet}`;

export function setChoiceOf(value: string): PaneSet | null {
  const [slideId, setId, ...rest] = value.split("|");
  if (!slideId || !setId || rest.length > 0 || setId === "empty") return null;
  return { slideId, setId: setId === noSet ? undefined : setId };
}

export function readySetsOf<Set extends { readonly status: string }>(
  sets: readonly Set[],
): readonly Set[] {
  return sets.filter((set) => set.status === "ready");
}

export function setGroupsFor(
  side: PaneSide,
  ids: Readonly<Record<PaneSide, string | undefined>>,
): readonly string[] {
  const own = ids[side];
  if (own === undefined) return [];
  const left = ids.left;
  return side === "left" || left === undefined || left === own ? [own] : [own, left];
}

export type BottomSets = Partial<Record<PaneSide, PaneSet>>;

export function setOnPane(
  side: PaneSide,
  ids: Readonly<Record<PaneSide, string | undefined>>,
  url: { setId: string | undefined; withSetId: string | undefined },
  bottoms: BottomSets,
): string | undefined {
  if (side === "left") return url.setId;
  if (side === "right") return url.withSetId;
  const kept = bottoms[side];
  return kept !== undefined && kept.slideId === ids[side] ? kept.setId : undefined;
}
