import type { Meta, StoryObj } from "@storybook/react-vite";
import { Button } from "../src/components/button.tsx";
import { PageHeader, PageHeaderSkeleton, SectionHeading } from "../src/components/page-header.tsx";

const meta = {
  title: "Layout/PageHeader",
  component: PageHeader,
  args: { title: "AI runs", lead: "3 runs in the last 30 days" },
} satisfies Meta<typeof PageHeader>;

export default meta;

type Story = StoryObj<typeof meta>;

export const WithActions: Story = { args: { actions: <Button>Download run list</Button> } };

export const LeadLoading: Story = { args: { leadLoading: true } };

export const Skeleton: Story = { render: () => <PageHeaderSkeleton /> };

export const WithSection: Story = {
  render: (args) => (
    <div className="grid gap-4">
      <PageHeader {...args} />
      <SectionHeading>Your tasks</SectionHeading>
    </div>
  ),
};
