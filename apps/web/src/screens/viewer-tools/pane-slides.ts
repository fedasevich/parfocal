import type { PaneSide } from "@parfocal/ui/components/viewer-tools";

export type PaneSlideIds = Partial<Record<PaneSide, string | undefined>>;

const sideBySide: readonly PaneSide[] = ["left", "right"];

type FolderSlide = { readonly id: string; readonly folder?: { readonly id: string } | null };

export function slidesToCompare<Slide extends FolderSlide>(
  all: readonly Slide[],
  slideId: string,
  asked?: string,
): Slide[] {
  const folderId = all.find((slide) => slide.id === slideId)?.folder?.id;
  if (folderId === undefined) return [...all];
  return all.filter((slide) => slide.folder?.id === folderId || slide.id === asked);
}

export function pickSlide(
  shown: PaneSlideIds,
  side: PaneSide,
  id: string,
  visible: readonly PaneSide[] = sideBySide,
): PaneSlideIds {
  const there = visible.find((other) => other !== side && shown[other] === id);
  if (there !== undefined) return { ...shown, [side]: id, [there]: shown[side] };
  return { ...shown, [side]: id };
}

export function swapSlides(shown: PaneSlideIds): PaneSlideIds {
  return { ...shown, left: shown.right, right: shown.left };
}
