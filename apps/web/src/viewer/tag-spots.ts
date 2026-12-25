export type SpotBox = { left: number; top: number; right: number; bottom: number };

export type TagWish = {
  readonly id: string;
  readonly region: SpotBox;
  readonly width: number;
  readonly height: number;
};

const gapPx = 8;

const overlaps = (a: SpotBox, b: SpotBox) =>
  a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

const spotsOf = ({ region, width, height }: TagWish): readonly (readonly [number, number])[] => [
  [region.right + gapPx, region.top],
  [region.right + gapPx, region.bottom - height],
  [region.left - gapPx - width, region.top],
  [region.left - gapPx - width, region.bottom - height],
  [region.left, region.top - gapPx - height],
  [region.left, region.bottom + gapPx],
];

export function placeTags(
  wishes: readonly TagWish[],
  view: { readonly width: number; readonly height: number },
): Map<string, { left: number; top: number }> {
  const taken: SpotBox[] = [];
  const placed = new Map<string, { left: number; top: number }>();
  for (const wish of wishes) {
    const { region } = wish;
    const seen =
      region.right > 0 && region.bottom > 0 && region.left < view.width && region.top < view.height;
    if (!seen) continue;
    for (const [x, y] of spotsOf(wish)) {
      const left = Math.round(x);
      const top = Math.round(y);
      const box = { left, top, right: left + wish.width, bottom: top + wish.height };
      if (taken.some((other) => overlaps(box, other))) continue;
      taken.push(box);
      placed.set(wish.id, { left, top });
      break;
    }
  }
  return placed;
}

export function chipTop(
  top: number,
  height: number,
  view: { readonly height: number },
  kept: { readonly top: number; readonly bottom: number },
): number {
  const floor = view.height - kept.bottom;
  if (top < kept.top && top + height > 0) return kept.top;
  if (top + height > floor && top < view.height) return floor - height;
  return top;
}
