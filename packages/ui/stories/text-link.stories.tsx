import type { Meta, StoryObj } from "@storybook/react-vite";
import { Icon } from "../src/components/icon.tsx";
import { TextLink } from "../src/components/text-link.tsx";

const meta = {
  title: "Controls/TextLink",
  component: TextLink,
  args: { children: "Show all" },
} satisfies Meta<typeof TextLink>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Alone: Story = {
  render: () => (
    <div className="grid justify-items-start gap-2">
      <TextLink>Try again</TextLink>
      <TextLink size="caption">Show 5 more slides</TextLink>
      <TextLink tone="quiet">
        <Icon name="comment" />
        Add a note
      </TextLink>
      <TextLink disabled>Not available</TextLink>
    </div>
  ),
};

export const InASentence: Story = {
  render: () => (
    <p className="m-0 max-w-xs text-body">
      Digits cannot set a type until the project has classes.{" "}
      <TextLink inline render={<a href="#classes" />}>
        Add classes in the project settings
      </TextLink>{" "}
      and come back.
    </p>
  ),
};
