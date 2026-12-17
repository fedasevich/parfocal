import type { Meta, StoryObj } from "@storybook/react-vite";
import { Button } from "../src/components/button.tsx";
import { SkeletonTableRows } from "../src/components/skeleton-layouts.tsx";
import {
  Table,
  TableBody,
  TableCell,
  TableEmpty,
  TableHead,
  TableHeader,
  TableRow,
} from "../src/components/table.tsx";
import { TableCard } from "../src/components/table-card.tsx";

const meta = {
  title: "Components/TableCard",
} satisfies Meta;

export default meta;

type Story = StoryObj<typeof meta>;

const runs = [
  { name: "Colon cell typer", project: "Lymph nodes 2026", status: "Done" },
  { name: "Tumor map", project: "Sentinel node AI evaluation", status: "Running" },
  { name: "Node classifier", project: "Sentinel node AI evaluation", status: "Failed" },
];

function RunTable({ state }: { state: "rows" | "loading" | "empty" }) {
  return (
    <Table aria-label="Runs">
      <TableHeader>
        <TableRow>
          <TableHead>Run</TableHead>
          <TableHead>Project</TableHead>
          <TableHead>Status</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {state === "loading" ? (
          <SkeletonTableRows label="Loading runs" rows={3} columns={3} />
        ) : null}
        {state === "empty" ? (
          <TableEmpty
            colSpan={3}
            title="No runs match these filters"
            action={<Button size="sm">Clear filters</Button>}
          />
        ) : null}
        {state === "rows"
          ? runs.map((run) => (
              <TableRow key={run.name}>
                <TableCell>{run.name}</TableCell>
                <TableCell>{run.project}</TableCell>
                <TableCell>{run.status}</TableCell>
              </TableRow>
            ))
          : null}
      </TableBody>
    </Table>
  );
}

const toolbar = (
  <>
    <input
      aria-label="Find a run"
      placeholder="Find a run"
      className="h-7 rounded-lg border border-line-strong px-2.5 text-body-sm"
    />
    <span className="flex-1" />
    <Button size="sm" variant="outline">
      View
    </Button>
  </>
);

const footer = (
  <>
    <span>3 runs</span>
    <span className="font-mono tabular-nums">1 h 49 min</span>
  </>
);

export const WithToolbarAndFooter: Story = {
  render: () => (
    <div className="w-[720px]">
      <TableCard toolbar={toolbar} footer={footer}>
        <RunTable state="rows" />
      </TableCard>
    </div>
  ),
};

export const Titled: Story = {
  render: () => (
    <div className="w-[720px]">
      <TableCard title="Projects" end={<span className="text-body-sm text-fg-dim">3 active</span>}>
        <RunTable state="rows" />
      </TableCard>
    </div>
  ),
};

export const Loading: Story = {
  render: () => (
    <div className="w-[720px]">
      <TableCard toolbar={toolbar}>
        <RunTable state="loading" />
      </TableCard>
    </div>
  ),
};

export const Empty: Story = {
  render: () => (
    <div className="w-[720px]">
      <TableCard toolbar={toolbar}>
        <RunTable state="empty" />
      </TableCard>
    </div>
  ),
};

export const Fill: Story = {
  render: () => (
    <div className="flex h-[160px] w-[720px] flex-col">
      <TableCard fill footer={footer}>
        <RunTable state="rows" />
      </TableCard>
    </div>
  ),
};
