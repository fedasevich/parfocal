import { useLingui } from "@lingui/react/macro";
import { Button } from "@parfocal/ui/components/button";
import { Icon } from "@parfocal/ui/components/icon";
import { IconButton } from "@parfocal/ui/components/icon-button";
import { Popover, PopoverContent, PopoverTrigger } from "@parfocal/ui/components/popover";
import { RadioGroup, RadioGroupItem } from "@parfocal/ui/components/radio-group";
import { Slider } from "@parfocal/ui/components/slider";
import { Hint } from "@parfocal/ui/components/zone";
import { cn } from "@parfocal/ui/lib/utils";
import { useEffect, useMemo, useRef, useState } from "react";
import { DockCard } from "./inspector-slots.tsx";
import { LookZone } from "./look-zone.tsx";
import {
  type ChannelChoice,
  type ChannelSpread,
  type ChannelView,
  channelView,
  displayOf,
  freeColor,
  type Rgb,
  spreadOf,
  useChannelChoices,
} from "./slide-channels.ts";
import {
  channelsDrawnAtOnce,
  startsVisible,
  type VivChannelLevels,
  type VivRoute,
} from "./viewer-engine.ts";

const Swatch = ({ color }: { color: Rgb }) => (
  <span
    aria-hidden="true"
    className="size-3.5 rounded-full border border-line-strong"
    style={{ background: `rgb(${color.join(" ")})` }}
  />
);

const sameColor = (a: Rgb, b: Rgb) => a.every((value, index) => value === b[index]);

type Spreads = Readonly<Record<number, ChannelSpread>>;

function useSpreads(levels: VivChannelLevels, shown: string): Spreads {
  const [spreads, setSpreads] = useState<Spreads>({});
  const asked = useRef(new Set<number>());
  const gone = useRef<AbortController | null>(null);
  useEffect(() => {
    const stop = new AbortController();
    gone.current = stop;
    const known = asked.current;
    return () => {
      stop.abort();
      known.clear();
    };
  }, []);
  useEffect(() => {
    const smallest = levels.levels.at(-1);
    const signal = gone.current?.signal;
    if (smallest === undefined || signal === undefined || shown === "") return;
    const missing = shown
      .split(",")
      .map(Number)
      .filter((c) => !asked.current.has(c));
    for (const c of missing) asked.current.add(c);
    for (const c of missing) {
      smallest.getRaster({ selection: { c }, signal }).then(
        ({ data }) => {
          if (!signal.aborted) setSpreads((held) => ({ ...held, [c]: spreadOf(data) }));
        },
        () => asked.current.delete(c),
      );
    }
  }, [levels, shown]);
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
  const title = t`Color of ${name}`;
  const current = listed.find(({ color }) => sameColor(color, channel.color))?.name ?? t`Custom`;
  return (
    <Popover>
      <PopoverTrigger
        aria-label={t`Color of ${name}: ${current}`}
        title={t`Change the color`}
        className="grid size-7 shrink-0 cursor-pointer place-items-center rounded-ctl border border-line-strong bg-btn-bg outline-none hover:bg-chrome-3 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-accent"
      >
        <Swatch color={channel.color} />
      </PopoverTrigger>
      <PopoverContent align="start" aria-label={title} className="w-56 gap-2">
        <b className="truncate text-body-sm font-semibold">{title}</b>
        <RadioGroup
          aria-label={title}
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
              <Swatch color={color} />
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
  removable,
  onChange,
}: {
  channel: ChannelView;
  inFile: Rgb | null;
  removable: boolean;
  onChange: (change: ChannelChoice) => void;
}) {
  const { t, i18n } = useLingui();
  const { name, visible, range, top } = channel;
  const numbers = new Intl.NumberFormat(i18n.locale);
  const low = numbers.format(Math.round(range[0]));
  const high = numbers.format(Math.round(range[1]));
  const hiding = visible ? t`Hide ${name}` : t`Show ${name}`;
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
        <IconButton
          icon={removable ? "close" : visible ? "eye" : "eye-off"}
          label={removable ? t`Remove ${name}` : hiding}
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
      <small className="text-caption text-fg-dim">{t`Range ${low} to ${high}`}</small>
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
  const palette = useColorNames();
  const count = levels.channels.length;
  const many = count > channelsDrawnAtOnce;
  const shownNow = levels.channels
    .map((_, index) => index)
    .filter((index) => choices[index]?.visible ?? startsVisible(index, count));
  const spreads = useSpreads(levels, shownNow.join(","));
  const sampleTop = levels.dtype === "Uint8" ? 255 : 65_535;
  const views = useMemo(
    () =>
      levels.channels.map((channel, index) =>
        channelView(channel, index, choices[index], spreads[index], sampleTop, count),
      ),
    [levels, choices, spreads, sampleTop, count],
  );
  useEffect(() => route.setChannelDisplay(displayOf(views)), [route, views]);
  const change = (index: number, part: ChannelChoice) =>
    choose(levels.channels.map((_, at) => ({ ...choices[at], ...(at === index ? part : {}) })));
  const add = (index: number) => {
    const wanted = views[index];
    if (wanted === undefined) return;
    const color = freeColor(
      palette.map((item) => item.color),
      wanted.color,
      views.filter(({ visible }) => visible).map((view) => view.color),
    );
    change(index, sameColor(color, wanted.color) ? { visible: true } : { visible: true, color });
  };
  const full = shownNow.length >= channelsDrawnAtOnce;
  const shownCount = shownNow.length;
  return (
    <DockCard section="display" order={-1}>
      <LookZone
        title={t`Stains`}
        sub={t`The channels of this slide. Your changes stay on this device.`}
        resetLabel={t`Reset stains`}
        changed={choices.length > 0}
        onReset={() => choose(null)}
        testId="display-channels"
      >
        <ul className="m-0 grid min-w-0 list-none gap-3 p-0">
          {views.map((channel, index) =>
            many && !channel.visible ? null : (
              <ChannelRow
                key={channel.id}
                channel={channel}
                removable={many}
                inFile={levels.channels[index]?.color ?? null}
                onChange={(part) => change(index, part)}
              />
            ),
          )}
        </ul>
        {many ? (
          <section
            className="grid min-w-0 gap-2"
            aria-label={t`Stains not shown`}
            data-testid="more-stains"
          >
            <p className="m-0 flex items-baseline justify-between gap-2 text-body-sm font-medium">
              {t`Add a stain`}
              <span className="text-caption font-normal text-fg-dim">{t`${shownCount} of ${count} shown`}</span>
            </p>
            <div className="flex min-w-0 flex-wrap gap-1.5">
              {views.map((channel, index) =>
                channel.visible ? null : (
                  <Button
                    key={channel.id}
                    size="sm"
                    variant="outline"
                    disabled={full}
                    aria-label={t`Show ${channel.name}`}
                    onClick={() => add(index)}
                    className="max-w-full"
                  >
                    <Icon name="plus" />
                    <span className="truncate">{channel.name}</span>
                  </Button>
                ),
              )}
            </div>
            {full ? (
              <Hint>
                {t`The viewer mixes up to ${channelsDrawnAtOnce} stains at once. Remove one to add another.`}
              </Hint>
            ) : null}
          </section>
        ) : null}
        <Hint>
          {t`The range is how much light the slide gave, from black to full color. Move the right end left to make a weak stain brighter, the left end right to darken haze.`}
        </Hint>
      </LookZone>
    </DockCard>
  );
}
