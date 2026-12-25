import { useLingui } from "@lingui/react/macro";
import { Icon } from "@parfocal/ui/components/icon";
import { Keycap } from "@parfocal/ui/components/keycap";
import { type BlockRect, type Point, placeBar } from "./cell-jump.ts";
import { type TypeId, type TypeOption, typeOptions } from "./type-bar.ts";

const ringRadius = 24;
const barHeight = 48;
const buttonWidth = 116;
const handleWidth = 64;
export const cellMargin = 24;

type TypeBarProps = {
  object: string;
  centre: Point;
  scale: number;
  radius?: number | undefined;
  size: { width: number; height: number };
  chosen: TypeId | undefined;
  onChoose: (option: TypeOption) => void;
  disabledReason?: string | undefined;
  blocked?: readonly BlockRect[] | undefined;
  onHide?: (() => void) | undefined;
};

export function TypeBar({
  object,
  centre,
  scale,
  radius,
  size,
  chosen,
  onChoose,
  disabledReason,
  blocked,
  onHide,
}: TypeBarProps) {
  const { t } = useLingui();
  const hideable = onHide !== undefined;
  const width = Math.min(
    size.width - 24,
    typeOptions.length * buttonWidth + 16 + (hideable ? handleWidth : 0),
  );
  const box = placeBar(
    centre,
    radius ?? ringRadius * scale,
    { width, height: barHeight },
    size,
    hideable ? cellMargin : undefined,
    undefined,
    blocked,
  );
  return (
    <div
      role="toolbar"
      aria-label={t`Type for ${object}`}
      data-testid="cell-type-bar"
      data-chosen={chosen ?? ""}
      title={disabledReason}
      data-theme="dark"
      className="pointer-events-auto absolute z-4 flex items-center gap-1 rounded-zone border border-line bg-chrome p-1 text-fg shadow-pop"
      style={{ left: box.left, top: box.top, width: box.width, height: box.height }}
    >
      {typeOptions.map((option) => (
        <button
          key={option.id}
          type="button"
          title={disabledReason ?? option.hint}
          disabled={disabledReason !== undefined}
          aria-pressed={chosen === option.id}
          onClick={() => onChoose(option)}
          className="flex h-full min-w-0 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-ctl border-0 bg-transparent px-2 text-body-sm font-medium whitespace-nowrap text-fg hover:bg-chrome-2 aria-pressed:bg-accent-soft disabled:cursor-not-allowed disabled:opacity-60"
        >
          <Keycap action={option.action} keys={option.key} size="sm" />
          {option.label}
        </button>
      ))}
      {hideable ? (
        <button
          type="button"
          title={t`Hide the type bar`}
          onClick={onHide}
          className="flex h-full w-14 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-ctl border-0 border-l border-line bg-transparent px-2 text-fg-dim hover:bg-chrome-2"
        >
          <Icon name="eye-off" />
          <span className="sr-only">{t`Hide the type bar`}</span>
          <Keycap action="dtypebar" keys="⇧B" size="sm" />
        </button>
      ) : null}
    </div>
  );
}
