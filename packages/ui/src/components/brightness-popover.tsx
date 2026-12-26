import { Trans, useLingui } from "@lingui/react/macro";
import { Button } from "@parfocal/ui/components/button";
import { ControlRow } from "@parfocal/ui/components/control-row";
import { Icon } from "@parfocal/ui/components/icon";
import { Keycap } from "@parfocal/ui/components/keycap";
import { Popover, PopoverContent, PopoverTrigger } from "@parfocal/ui/components/popover";
import { Slider } from "@parfocal/ui/components/slider";
import { keyText } from "@parfocal/ui/lib/key-text";
import { cn } from "@parfocal/ui/lib/utils";

type SlideLook = {
  brightness: number;
  contrast: number;
  locked?: { brightness: boolean; contrast: boolean; reason: string };
  onBrightnessChange: (value: number) => void;
  onContrastChange: (value: number) => void;
};

type BrightnessPopoverProps = {
  look: SlideLook;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  defaultOpen?: boolean;
};

const brightnessRange = { min: 20, max: 140 };
const contrastRange = { min: 50, max: 200 };
const sliderStep = 5;
const buttonStep = 10;

const slideLookChanged = ({ brightness, contrast, locked }: SlideLook) =>
  (brightness !== 100 && !locked?.brightness) || (contrast !== 100 && !locked?.contrast);

function resetSlideLook(look: SlideLook) {
  if (look.brightness !== 100 && !look.locked?.brightness) look.onBrightnessChange(100);
  if (look.contrast !== 100 && !look.locked?.contrast) look.onContrastChange(100);
}

function LookRow({
  label,
  name,
  less,
  more,
  value,
  range,
  reason,
  onChange,
}: {
  label: string;
  name: string;
  less: string;
  more: string;
  value: number;
  range: { min: number; max: number };
  reason: string | undefined;
  onChange: (value: number) => void;
}) {
  const { t } = useLingui();
  const { min, max } = range;
  const step = (by: number) => onChange(Math.min(max, Math.max(min, value + by)));
  return (
    <ControlRow
      label={label}
      locked={
        reason === undefined
          ? undefined
          : { value: `${value}%`, reason: t`Locked by the task: ${reason}` }
      }
    >
      {() => (
        <div className="flex items-center gap-2 @max-[230px]:flex-wrap @max-[230px]:justify-between">
          <Button
            size="icon-sm"
            className="@max-[230px]:size-11 max-sm:size-11"
            aria-label={less}
            disabled={value <= min}
            onClick={() => step(-buttonStep)}
          >
            −
          </Button>
          <Slider
            className="min-w-0 flex-1 @max-[230px]:order-3 @max-[230px]:basis-full"
            min={min}
            max={max}
            step={sliderStep}
            value={value}
            onValueChange={(next: number | readonly number[]) =>
              onChange(typeof next === "number" ? next : (next[0] ?? 100))
            }
            getAriaLabel={() => name}
          />
          <Button
            size="icon-sm"
            className="@max-[230px]:order-2 @max-[230px]:size-11 max-sm:size-11"
            aria-label={more}
            disabled={value >= max}
            onClick={() => step(buttonStep)}
          >
            +
          </Button>
          <span className="min-w-10 text-right font-mono text-body-sm @max-[230px]:order-1">
            {value}%
          </span>
        </div>
      )}
    </ControlRow>
  );
}

function SlideLookRows({ look }: { look: SlideLook }) {
  const { t } = useLingui();
  const { locked } = look;
  return (
    <>
      <LookRow
        label={t`Brightness`}
        name={t`Slide brightness`}
        less={t`Dimmer`}
        more={t`Brighter`}
        value={look.brightness}
        range={brightnessRange}
        reason={locked?.brightness ? locked.reason : undefined}
        onChange={look.onBrightnessChange}
      />
      <LookRow
        label={t`Contrast`}
        name={t`Slide contrast`}
        less={t`Less contrast`}
        more={t`More contrast`}
        value={look.contrast}
        range={contrastRange}
        reason={locked?.contrast ? locked.reason : undefined}
        onChange={look.onContrastChange}
      />
    </>
  );
}

function BrightnessPopover({ look, open, onOpenChange, defaultOpen }: BrightnessPopoverProps) {
  const { t } = useLingui();
  const { brightness, contrast } = look;
  const contrastShown = contrast !== 100;
  return (
    <Popover
      {...(open === undefined ? {} : { open })}
      {...(onOpenChange ? { onOpenChange } : {})}
      {...(defaultOpen === undefined ? {} : { defaultOpen })}
    >
      <PopoverTrigger
        title={keyText(t`Slide brightness (⌥↑ / ⌥↓) and contrast (⌥⇧↑ / ⌥⇧↓)`)}
        className={cn(
          "inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-ctl border border-line-strong bg-btn-bg px-2 text-body-sm text-fg outline-none hover:bg-chrome-3 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-accent",
          (brightness !== 100 || contrastShown) && "border-accent text-accent",
        )}
      >
        <Icon name="sun" />
        <span className="sr-only">{t`Slide brightness`}</span>
        <span className="font-mono">{brightness}%</span>
        <span className="sr-only">{t`contrast`}</span>
        {contrastShown ? (
          <>
            <Icon name="contrast" />
            <span className="font-mono @max-[560px]:sr-only">{contrast}%</span>
          </>
        ) : (
          <span className="sr-only">{contrast}%</span>
        )}
      </PopoverTrigger>
      <PopoverContent
        align="end"
        aria-label={t`Slide brightness and contrast`}
        className="w-80 max-w-(--available-width) gap-3"
      >
        <div className="flex items-center justify-between">
          <b className="text-body-sm font-semibold">
            <Trans>Slide light</Trans>
          </b>
          <Button
            size="sm"
            variant="ghost"
            aria-label={t`Reset slide light`}
            onClick={() => resetSlideLook(look)}
            disabled={!slideLookChanged(look)}
          >
            <Trans>Reset</Trans>
          </Button>
        </div>
        <SlideLookRows look={look} />
        <p className="m-0 text-caption leading-[1.45] text-fg-dim">
          {t`Changes how slides look to you on this device, never the file.`}{" "}
          <Trans>
            <Keycap keys="⌥↑" /> <Keycap keys="⌥↓" /> <Keycap keys="⌥0" /> for brightness, with{" "}
            <Keycap keys="⇧" /> for contrast.
          </Trans>
        </p>
      </PopoverContent>
    </Popover>
  );
}

export {
  BrightnessPopover,
  type BrightnessPopoverProps,
  resetSlideLook,
  type SlideLook,
  SlideLookRows,
  slideLookChanged,
};
