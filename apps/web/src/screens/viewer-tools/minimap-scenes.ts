import { magnificationBarRect } from "@parfocal/ui/lib/magnification-bar";
import { type MapRect, type MinimapSize, minimapBox } from "@parfocal/ui/lib/minimap-box";
import { hpfSize } from "../review/slide-geometry.ts";
import type { Camera } from "../review/slide-still.tsx";
import type { HotSpot, ScreenRect } from "./minimap-placement.ts";
import { chromeBlocks, hotWeight } from "./minimap-weights.ts";
import { autoRegionProposals, cellsUnderReview } from "./tool-geometry.ts";
import { areaExtent, coverHome, type Size, toScreen } from "./tool-maths.ts";

export type MapSpots = {
  hot: HotSpot[];
  blocked: ScreenRect[];
  size: MinimapSize;
  extent: MapRect;
};

export const dockSize = { width: 272, height: 48, fromBottom: 14 };

export function dockBlock(size: Size): ScreenRect {
  return [
    size.width / 2 - dockSize.width / 2,
    size.height - dockSize.fromBottom - dockSize.height,
    dockSize.width,
    dockSize.height,
  ];
}

export function barBlocks(size: Size, state: { open: boolean; docked: boolean }): ScreenRect[] {
  const bar = magnificationBarRect(size, {
    open: state.open,
    brightnessChanged: false,
    docked: state.docked,
  });
  return state.docked ? [bar, dockBlock(size)] : [bar];
}

export const annotateCentre = cellsUnderReview[2] ?? { x: 676, y: 834 };

export const annotatePromptBox = {
  x: annotateCentre.x - 110,
  y: annotateCentre.y - 150,
  size: 300,
};

export const annotateHome = coverHome(hpfSize, [annotateCentre.x + 60, annotateCentre.y], 1.6);

export function annotateSpots(
  shown: Camera,
  size: Size,
  chrome: { openThread?: ScreenRect | null; cellsPanel?: ScreenRect | null } = {},
  docked = false,
): MapSpots {
  const corner = toScreen(shown, size, [annotatePromptBox.x, annotatePromptBox.y]);
  const hot: HotSpot[] = autoRegionProposals.map((cell) => {
    const at = toScreen(shown, size, [cell.x, cell.y]);
    return [at.x, at.y, hotWeight.proposal];
  });
  const blocked: ScreenRect[] = [
    ...(docked
      ? barBlocks(size, { open: false, docked })
      : [[size.width / 2 - 250, size.height - 58, 500, 50] as ScreenRect]),
    [size.width / 2 - 370, 6, 740, 50],
    [
      corner.x,
      corner.y,
      annotatePromptBox.size * shown.scale,
      annotatePromptBox.size * shown.scale,
    ],
    ...chromeBlocks(chrome),
  ];
  return { hot, blocked, size: "compact", extent: areaExtent("T2") };
}

export const mapBoxOf = (spots: MapSpots) => minimapBox(spots.size, spots.extent);
