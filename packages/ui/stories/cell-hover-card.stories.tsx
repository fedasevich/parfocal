import { classColors } from "@parfocal/tokens";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { CellHoverCard, type HoverCell } from "../src/components/cell-hover-card.tsx";

const meta = { title: "Components/Cell hover card" } satisfies Meta;

export default meta;

type Story = StoryObj<typeof meta>;

const tumor = { name: "Tumor", colour: classColors.tumor };
const immune = { name: "Immune", colour: classColors.immune };
const stroma = { name: "Stroma", colour: classColors.stroma };

const cards: HoverCell[] = [
  {
    id: "C1",
    type: tumor,
    aiType: null,
    certainty: { form: "number", text: "91% sure", band: "confident" },
    calls: [
      { ...tumor, probability: 0.91 },
      { ...immune, probability: 0.06 },
      { ...stroma, probability: 0.03 },
    ],
  },
  {
    id: "C2",
    type: immune,
    aiType: tumor,
    certainty: { form: "number", text: "48% sure", band: "unsure" },
  },
  {
    id: "C3",
    type: stroma,
    aiType: null,
    certainty: { form: "word", band: "likely", text: "fairly sure" },
  },
  {
    id: "C4",
    type: stroma,
    aiType: null,
    certainty: { form: "color", text: "unsure", band: "doubtful" },
  },
  { id: "C5", type: null, aiType: null, certainty: null },
];

export const EveryStateInBothThemes: Story = {
  render: () => (
    <div className="grid grid-cols-2 gap-4">
      {(["dark", "light"] as const).map((theme) => (
        <div key={theme} data-theme={theme} className="grid gap-3 rounded-zone bg-page p-5">
          {cards.map((cell) => (
            <CellHoverCard key={cell.id} cell={cell} />
          ))}
        </div>
      ))}
    </div>
  ),
};
