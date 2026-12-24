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

export function placeHoverCard(
  cell: Box,
  card: Size,
  area: Size,
  blocks: readonly Box[] = [],
): { left: number; top: number; side: "right" | "left" | "above" | "below" } {
  const middleX = (cell.left + cell.right - card.width) / 2;
  const middleY = (cell.top + cell.bottom - card.height) / 2;
  const maxLeft = area.width - card.width - margin;
  const maxTop = area.height - card.height - margin;
  const beside = clamp(middleY, margin, maxTop);
  const along = clamp(middleX, margin, maxLeft);
  const spots = [
    { side: "right" as const, left: cell.right + gap, top: beside },
    { side: "left" as const, left: cell.left - gap - card.width, top: beside },
    { side: "above" as const, left: along, top: cell.top - gap - card.height },
    { side: "below" as const, left: along, top: cell.bottom + gap },
  ];
  const inside = spots.filter(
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
