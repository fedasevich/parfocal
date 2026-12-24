export type Box = {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
};

type Size = { readonly width: number; readonly height: number };

const gap = 10;
const margin = 8;

const overlaps = (a: Box, b: Box) =>
  a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;

const clamp = (value: number, low: number, high: number) =>
  Math.max(low, Math.min(value, Math.max(low, high)));

type Side = "right" | "left" | "above" | "below";

type Spot = { readonly left: number; readonly top: number; readonly side: Side };

function clearAbove(spot: Spot, card: Size, blocks: readonly Box[]): Spot {
  let { top } = spot;
  for (const block of [...blocks].sort((a, b) => b.top - a.top)) {
    const box = {
      left: spot.left,
      top,
      right: spot.left + card.width,
      bottom: top + card.height,
    };
    if (overlaps(box, block)) top = block.top - gap - card.height;
  }
  return { ...spot, top };
}

export function placeHoverCard(
  cell: Box,
  card: Size,
  area: Size,
  blocks: readonly Box[] = [],
  strip: Box | null = null,
): Spot {
  const middleX = (cell.left + cell.right - card.width) / 2;
  const middleY = (cell.top + cell.bottom - card.height) / 2;
  const maxLeft = area.width - card.width - margin;
  const maxTop = area.height - card.height - margin;
  const beside = clamp(middleY, margin, maxTop);
  const along = clamp(middleX, margin, maxLeft);
  const spotsOf = (around: Box): Spot[] => [
    { side: "right", left: around.right + gap, top: beside },
    { side: "left", left: around.left - gap - card.width, top: beside },
    { side: "above", left: along, top: around.top - gap - card.height },
    { side: "below", left: along, top: around.bottom + gap },
  ];
  const besideStrip = (): Spot[] => {
    if (strip === null) return [];
    const [right, left, above, below] = spotsOf(strip) as [Spot, Spot, Spot, Spot];
    return [above, clearAbove(above, card, blocks), right, left, below];
  };
  const inside = [...besideStrip(), ...spotsOf(cell)].filter(
    ({ left, top }) => left >= margin && left <= maxLeft && top >= margin && top <= maxTop,
  );
  const clear = inside.find(({ left, top }) => {
    const box = { left, top, right: left + card.width, bottom: top + card.height };
    return !blocks.some((block) => overlaps(box, block));
  });
  const chosen = clear ?? inside[0];
  if (chosen !== undefined) return chosen;
  return { side: "right", left: clamp(cell.right + gap, margin, maxLeft), top: beside };
}
