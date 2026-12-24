import { classColors } from "@parfocal/tokens";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { AiCall, CertaintyBar, TypeBadge } from "../src/components/ai-call.tsx";
import { bandOf } from "../src/lib/confidence-words.ts";

const meta = { title: "Components/AI call" } satisfies Meta;

export default meta;

type Story = StoryObj<typeof meta>;

const scores = [1, 0.72, 0.48, 0.31];

function Theme({ theme }: { theme: "dark" | "light" }) {
  return (
    <div data-theme={theme} className="grid gap-5 rounded-zone bg-chrome p-5 text-fg">
      {Object.entries(classColors).map(([name, colour]) => (
        <div key={name} data-class={name} className="grid gap-2">
          {scores.map((score) => (
            <p key={score} className="m-0 text-title leading-snug font-semibold">
              <AiCall
                parts={{
                  before: "The AI says T1 is ",
                  type: name,
                  after: "",
                  sure: `${Math.round(score * 100)}% sure`,
                  end: ".",
                }}
                colour={colour}
                band={bandOf(score)}
                share={score}
              />
            </p>
          ))}
        </div>
      ))}
      <div data-class="words" className="grid gap-2">
        {(["confident", "likely", "unsure", "doubtful"] as const).map((band) => (
          <span key={band} className="flex items-center gap-2 text-body-sm text-fg-dim">
            <TypeBadge colour={classColors.immune}>immune</TypeBadge> {band}
            <CertaintyBar band={band} />
          </span>
        ))}
      </div>
    </div>
  );
}

export const EveryClassAndCertaintyInBothThemes: Story = {
  render: () => (
    <div className="grid grid-cols-2 gap-4">
      <Theme theme="dark" />
      <Theme theme="light" />
    </div>
  ),
};
