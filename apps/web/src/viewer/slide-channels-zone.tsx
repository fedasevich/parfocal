import { useLingui } from "@lingui/react/macro";
import { Button } from "@parfocal/ui/components/button";
import { IconButton } from "@parfocal/ui/components/icon-button";
import { Popover, PopoverContent, PopoverTrigger } from "@parfocal/ui/components/popover";
import { RadioGroup, RadioGroupItem } from "@parfocal/ui/components/radio-group";
import { Slider } from "@parfocal/ui/components/slider";
import { Hint, Zone } from "@parfocal/ui/components/zone";
import { cn } from "@parfocal/ui/lib/utils";
import { useEffect, useMemo, useState } from "react";
import { DockCard } from "./inspector-slots.tsx";
import {
  type ChannelChoice,
  type ChannelSpread,
  type ChannelView,
  channelView,
  displayOf,
  type Rgb,
  spreadOf,
  useChannelChoices,
} from "./slide-channels.ts";
import type { VivChannelLevels, VivRoute } from "./viewer-engine.ts";

const css = (color: Rgb) => `rgb(${color.join(" ")})`;

const sameColor = (a: Rgb, b: Rgb) => a.every((value, index) => value === b[index]);

function useSpreads(levels: VivChannelLevels): readonly ChannelSpread[] | null {
  const [spreads, setSpreads] = useState<readonly ChannelSpread[] | null>(null);
  useEffect(() => {
    const smallest = levels.levels.at(-1);
    if (smallest === undefined) return;
    const stop = new AbortController();
    Promise.all(
      levels.channels.map((_, c) =>
        smallest.getRaster({ selection: { c }, signal: stop.signal }).then(({ data }) => data),
      ),
    ).then(
      (planes) => {
        if (!stop.signal.aborted) setSpreads(planes.map(spreadOf));
      },
      () => undefined,
    );
    return () => stop.abort();
  }, [levels]);
  return spreads;
}

function useColorNames(): readonly { readonly name: string; readonly color: Rgb }[] {
  const { t } = useLingui();
  return [
    { name: t`Blue`, color: [0, 0, 255] },
    { name: t`Cyan`, color: [0, 255, 255] },
    { name: t`Green`, color: [0, 255, 0] },
    { name: t`Yellow`, color: [255, 255, 0] },
    { name: t`Orange`, color: [255, 128, 0] },
    { name: t`Red`, color: [255, 0, 0] },
    { name: t`Magenta`, color: [255, 0, 255] },
    { name: t`White`, color: [255, 255, 255] },
  ];
}

function ColorPick({
  channel,
  inFile,
  onPick,
}: {
  channel: ChannelView;
  inFile: Rgb | null;
  onPick: (color: Rgb) => void;
}) {
  const { t } = useLingui();
  const names = useColorNames();
  const listed =
    inFile === null || names.some(({ color }) => sameColor(color, inFile))
      ? names
      : [{ name: t`Color in the file`, color: inFile }, ...names];
  const { name } = channel;
  const current = listed.find(({ color }) => sameColor(color, channel.color))?.name ?? t`Custom`;
  return (
    <Popover>
      <PopoverTrigger
        aria-label={t`Color of ${name}: ${current}`}
        title={t`Change the color`}
        className="grid size-7 shrink-0 cursor-pointer place-items-center rounded-ctl border border-line-strong bg-btn-bg outline-none hover:bg-chrome-3 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-accent"
      >
        <span
          aria-hidden="true"
          className="size-3.5 rounded-full border border-line-strong"
          style={{ background: css(channel.color) }}
        />
      </PopoverTrigger>
      <PopoverContent align="start" aria-label={t`Color of ${name}`} className="w-56 gap-2">
        <b className="truncate text-body-sm font-semibold">{t`Color of ${name}`}</b>
        <RadioGroup
          aria-label={t`Color of ${name}`}
          className="gap-0.5"
          value={current}
          onValueChange={(next) => {
            const picked = listed.find((item) => item.name === next);
            if (picked) onPick(picked.color);
          }}
        >
          {listed.map(({ name: label, color }) => (
            <label
              key={label}
              className="flex min-h-8 cursor-pointer items-center gap-2.5 rounded-ctl px-2 text-body-sm hover:bg-chrome-3 has-data-checked:bg-accent-soft"
            >
              <RadioGroupItem value={label} />
              <span
                aria-hidden="true"
                className="size-3.5 rounded-full border border-line-strong"
                style={{ background: css(color) }}
              />
              {label}
            </label>
          ))}
        </RadioGroup>
      </PopoverContent>
    </Popover>
  );
}

function ChannelRow({
  channel,
  inFile,
  onChange,
}: {
  channel: ChannelView;
  inFile: Rgb | null;
  onChange: (change: ChannelChoice) => void;
}) {
  const { t, i18n } = useLingui();
  const { name, visible, range, top } = channel;
  const numbers = new Intl.NumberFormat(i18n.locale);
  const low = numbers.format(Math.round(range[0]));
  const high = numbers.format(Math.round(range[1]));
  const rangeText = t`${low} to ${high}`;
  return (
    <li className="grid min-w-0 gap-0.5" data-testid="slide-channel" data-visible={visible}>
      <div className="flex min-w-0 items-center gap-2">
        <ColorPick channel={channel} inFile={inFile} onPick={(color) => onChange({ color })} />
        <span
          title={name}
          className={cn(
            "min-w-0 flex-1 truncate text-body-sm font-medium",
            !visible && "text-fg-dim",
          )}
        >
          {name}
        </span>
        <span className="shrink-0 font-mono text-caption text-fg-dim @max-[230px]:hidden">
          {rangeText}
        </span>
        <IconButton
          icon={visible ? "eye" : "eye-off"}
          label={visible ? t`Hide ${name}` : t`Show ${name}`}
          size="sm"
          onClick={() => onChange({ visible: !visible })}
        />
      </div>
      <Slider
        value={[...range]}
        min={0}
        max={top}
        step={Math.max(1, Math.round(top / 200))}
        minStepsBetweenValues={1}
        disabled={!visible}
        getAriaLabel={(index) =>
          index === 0 ? t`${name}, shown as black` : t`${name}, shown at full color`
        }
        onValueChange={(next: number | readonly number[]) => {
          if (typeof next === "number") return;
          const [from = 0, to = top] = next;
          if (from < to) onChange({ range: [from, to] });
        }}
      />
      <span
        aria-hidden="true"
        className="hidden font-mono text-caption text-fg-dim @max-[230px]:block"
      >
        {rangeText}
      </span>
    </li>
  );
}

export function SlideChannels({
  route,
  levels,
  slideId,
}: {
  route: VivRoute;
  levels: VivChannelLevels;
  slideId: string;
}) {
  const { t } = useLingui();
  const [choices, choose] = useChannelChoices(slideId);
  const spreads = useSpreads(levels);
  const sampleTop = levels.dtype === "Uint8" ? 255 : 65_535;
  const views = useMemo(
    () =>
      levels.channels.map((channel, index) =>
        channelView(channel, index, choices[index], spreads?.[index], sampleTop),
      ),
    [levels, choices, spreads, sampleTop],
  );
  useEffect(() => route.setChannelDisplay(displayOf(views)), [route, views]);
  const change = (index: number, part: ChannelChoice) =>
    choose(levels.channels.map((_, at) => ({ ...choices[at], ...(at === index ? part : {}) })));
  return (
    <DockCard section="display" order={-1}>
      <div className="@container min-w-0">
        <Zone
          title={t`Stains`}
          sub={
            <span className="@max-[230px]:hidden">{t`The channels of this slide. Your changes stay on this device.`}</span>
          }
          end={
            <Button
              size="sm"
              variant="ghost"
              aria-label={t`Reset stains`}
              disabled={choices.length === 0}
              onClick={() => choose(null)}
            >
              {t`Reset`}
            </Button>
          }
          data-testid="display-channels"
        >
          <ul className="m-0 grid min-w-0 list-none gap-3 p-0">
            {views.map((channel, index) => (
              <ChannelRow
                key={channel.id}
                channel={channel}
                inFile={levels.channels[index]?.color ?? null}
                onChange={(part) => change(index, part)}
              />
            ))}
          </ul>
          <Hint>
            {t`Move the right end left to make a weak stain brighter. Move the left end right to darken haze.`}
          </Hint>
        </Zone>
      </div>
    </DockCard>
  );
}
