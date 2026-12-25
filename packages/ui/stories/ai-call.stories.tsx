import { classColors } from "@parfocal/tokens";
import type { Meta, StoryObj } from "@storybook/react-vite";
import type { ReactNode } from "react";
import { AiAnswer, Certainty, TypeBadge } from "../src/components/ai-call.tsx";
import { Icon } from "../src/components/icon.tsx";
import { type AiCertainty, isLowCertainty } from "../src/lib/ai-call.ts";
import { bandOf } from "../src/lib/confidence-words.ts";

const meta = { title: "Components/AI call" } satisfies Meta;

export default meta;

type Story = StoryObj<typeof meta>;

type ThemeName = "dark" | "light";

const themes: readonly ThemeName[] = ["light", "dark"];

const scores = [1, 0.98, 0.61, 0.3];

const words = {
  confident: "very sure",
  likely: "fairly sure",
  unsure: "not very sure",
  doubtful: "unsure",
};

const numberOf = (score: number): AiCertainty => ({
  form: "number",
  text: `${Math.round(score * 100)}% sure`,
  band: bandOf(score),
});

const wordOf = (score: number): AiCertainty => ({
  form: "word",
  text: words[bandOf(score)],
  band: bandOf(score),
});

const colorOf = (score: number): AiCertainty => ({ ...wordOf(score), form: "color" });

const settings: readonly { name: string; certainty: (score: number) => AiCertainty | null }[] = [
  { name: "Number", certainty: numberOf },
  { name: "Words", certainty: wordOf },
  { name: "Colour", certainty: colorOf },
  { name: "Hidden", certainty: () => null },
];

function Theme({ theme, children }: { theme: ThemeName; children: ReactNode }) {
  return (
    <div
      data-theme={theme}
      className="grid content-start gap-6 rounded-zone bg-chrome p-6 text-body text-fg"
    >
      {children}
    </div>
  );
}

const Column = ({ name, children }: { name: string; children: ReactNode }) => (
  <section data-column={name} className="grid content-start gap-4">
    <h3 className="m-0 border-b border-line pb-2 text-body font-semibold text-fg">{name}</h3>
    {children}
  </section>
);

function EarlierLine({ score }: { score: number }) {
  const low = isLowCertainty(bandOf(score));
  return (
    <p className="m-0 text-lead">
      <TypeBadge colour={classColors.tumor}>Tumor</TypeBadge>,{" "}
      <span className={low ? "text-warn" : undefined}>
        {Math.round(score * 100)}%{" "}
        <span className="whitespace-nowrap">
          sure
          <span
            className={`ml-2 inline-flex items-center gap-1 align-middle ${low ? "text-warn" : "text-fg-dim"}`}
          >
            <span className="inline-block h-1.5 w-12 overflow-hidden rounded-full bg-chrome-3 shadow-[inset_0_0_0_1px_var(--line-strong)]">
              <i
                className="block h-full rounded-full bg-current"
                style={{ width: `${Math.round(score * 100)}%` }}
              />
            </span>
            {low ? <Icon name="warn" size="xs" /> : null}
          </span>
        </span>
      </span>{" "}
      · 74.0 µm across
    </p>
  );
}

const ticks = Array.from({ length: 11 }, (_, index) => index);
const tickX = (share: number) => 6 + share * 100;

function TickScale({ score }: { score: number }) {
  const low = isLowCertainty(bandOf(score));
  const x = tickX(score);
  return (
    <svg
      viewBox="0 0 112 18"
      width="112"
      height="18"
      aria-hidden="true"
      data-slot="certainty-scale"
      className="shrink-0"
    >
      {ticks.map((tick) => {
        const height = tick % 10 === 0 ? 9 : tick === 5 ? 7 : 5;
        return (
          <path
            key={tick}
            d={`M${tickX(tick / 10)} 17v${-height}`}
            stroke={tick % 10 === 0 ? "var(--fg-dim)" : "var(--line-strong)"}
            strokeWidth="1.5"
            strokeLinecap="round"
          />
        );
      })}
      <path d={`M${x - 4.5} 0h9l-4.5 6.5Z`} fill={low ? "var(--warn)" : "var(--fg)"} />
    </svg>
  );
}

function ScaleAnswer({ score }: { score: number }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <TypeBadge colour={classColors.tumor}>Tumor</TypeBadge>
      <span className="flex items-center gap-3">
        <TickScale score={score} />
        <span className="min-w-22 text-right">
          <Certainty certainty={numberOf(score)} />
        </span>
      </span>
    </div>
  );
}

function Region({ children }: { children: ReactNode }) {
  return (
    <div className="grid gap-2">
      <p className="m-0 text-body text-fg-dim">
        <b className="font-semibold text-fg">T15</b>, 74 µm across
      </p>
      <small className="text-caption font-semibold text-fg-dim">AI says</small>
      {children}
    </div>
  );
}

function Designs({ theme }: { theme: ThemeName }) {
  return (
    <Theme theme={theme}>
      <div className="grid grid-cols-[repeat(3,320px)] gap-12">
        <Column name="Before">
          {scores.map((score) => (
            <div key={score} className="grid min-h-19 content-start gap-2">
              <small className="text-body-sm font-semibold text-fg-dim">AI says</small>
              <EarlierLine score={score} />
            </div>
          ))}
        </Column>
        <Column name="Built: a quiet row">
          {scores.map((score) => (
            <Region key={score}>
              <AiAnswer type="Tumor" colour={classColors.tumor} certainty={numberOf(score)} />
            </Region>
          ))}
        </Column>
        <Column name="Second idea: a scale of ticks">
          {scores.map((score) => (
            <Region key={score}>
              <ScaleAnswer score={score} />
            </Region>
          ))}
        </Column>
      </div>
    </Theme>
  );
}

export const ThreeDesignsSideBySide: Story = {
  render: () => (
    <div data-testid="designs" className="grid w-fit gap-4">
      {themes.map((theme) => (
        <Designs key={theme} theme={theme} />
      ))}
    </div>
  ),
};

export const ScaleOfTicks: Story = {
  render: () => (
    <div className="grid w-fit grid-cols-[repeat(2,368px)] gap-4">
      {themes.map((theme) => (
        <Theme key={theme} theme={theme}>
          {scores.map((score) => (
            <ScaleAnswer key={score} score={score} />
          ))}
        </Theme>
      ))}
    </div>
  ),
};

export const EveryClassAndCertaintyInBothThemes: Story = {
  render: () => (
    <div className="grid grid-cols-2 gap-4">
      {themes.map((theme) => (
        <Theme key={theme} theme={theme}>
          {settings.map(({ name, certainty }) => (
            <div key={name} data-setting={name} className="grid gap-2">
              <small className="text-caption font-semibold text-fg-dim">{name}</small>
              {scores.map((score) => (
                <AiAnswer
                  key={score}
                  type="Tumor"
                  colour={classColors.tumor}
                  certainty={certainty(score)}
                />
              ))}
            </div>
          ))}
          <div className="flex flex-wrap gap-2">
            {Object.entries(classColors).map(([name, colour]) => (
              <TypeBadge key={name} colour={colour}>
                {name}
              </TypeBadge>
            ))}
          </div>
        </Theme>
      ))}
    </div>
  ),
};
