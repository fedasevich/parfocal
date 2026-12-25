export const stageMargin = 16;

const hostBottom = 24;
const noticeHeight = 40;
const gap = 12;
const cornerButtonHeight = 40;

const controls = [
  '[data-testid="whole-slide-button"]',
  '[data-testid="stage-guided-view"]',
  '[data-testid="cell-type-bar"]',
  '[data-testid="stage-cells-grid"]',
  '[data-slot="magnification-bar"]',
  '[data-slot="stage-tools"]',
  '[data-slot="smart-minimap"]',
].join(",");

export type Block = {
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
};

export type Across = Pick<Block, "left" | "right">;

export function bottomClearOf(stage: Block, across: Across, blocks: readonly Block[]): number {
  const beside = blocks
    .filter((block) => block.right > across.left - gap && block.left < across.right + gap)
    .sort((a, b) => b.bottom - a.bottom);
  const highest = stage.top + (stage.bottom - stage.top) / 2;
  let bottom = stage.bottom - stageMargin - cornerButtonHeight - gap;
  for (const block of beside) {
    const meets = block.bottom > bottom - noticeHeight - gap && block.top < bottom + gap;
    if (meets && block.top - gap - noticeHeight > highest)
      bottom = Math.min(bottom, block.top - gap);
  }
  return bottom;
}

export function noticeLift(host: HTMLElement, across: Across): number {
  const stage = host.closest<HTMLElement>('[data-testid="slide-stage"]') ?? host;
  const blocks = [...stage.querySelectorAll<HTMLElement>(controls)]
    .filter((node) => node.checkVisibility({ visibilityProperty: true }))
    .map((node) => node.getBoundingClientRect())
    .filter((box) => box.width > 0 && box.height > 0);
  const bottom = bottomClearOf(stage.getBoundingClientRect(), across, blocks);
  return Math.max(0, Math.round(window.innerHeight - hostBottom - bottom));
}
