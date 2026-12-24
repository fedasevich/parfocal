import { ClassSwatch, DecisionBadge, DecisionDot } from "@parfocal/ui/components/marks";
import type { Meta, StoryObj } from "@storybook/react-vite";

const meta = {
  title: "Components/Marks",
  component: DecisionDot,
  args: { decision: "agree" },
} satisfies Meta<typeof DecisionDot>;

export default meta;

type Story = StoryObj<typeof meta>;

export const DotsForDecisionsAndSquaresForClasses: Story = {
  render: () => (
    <div className="grid gap-4 bg-chrome p-4 text-body-sm text-fg">
      {(["agree", "disagree", "unsure", "open", "added"] as const).map((decision) => (
        <span key={decision} className="flex items-center gap-2">
          <DecisionDot decision={decision} />
          <DecisionDot decision={decision} size="sm" />
          {decision === "added" ? null : (
            <DecisionBadge decision={decision === "open" ? undefined : decision} />
          )}
          {decision}
        </span>
      ))}
      <span className="flex items-center gap-2">
        <ClassSwatch color="var(--c-tumor)" />
        <ClassSwatch color="var(--c-stroma)" />
        class
      </span>
    </div>
  ),
};
