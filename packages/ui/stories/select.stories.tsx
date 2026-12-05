import type { Meta, StoryObj } from "@storybook/react-vite";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "../src/components/select.tsx";

const meta = {
  title: "Controls/Select",
  component: Select,
} satisfies Meta<typeof Select>;

export default meta;

type Story = StoryObj<typeof meta>;

const classes = [
  { label: "Tumour", value: "tumour" },
  { label: "Stroma", value: "stroma" },
  { label: "Immune", value: "immune" },
  { label: "Other", value: "other" },
];

function Example({ open }: { open: boolean }) {
  return (
    <Select items={classes} defaultValue="stroma" defaultOpen={open}>
      <SelectTrigger className="w-44" aria-label="Cell class">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectGroup>
          <SelectLabel>Cell class</SelectLabel>
          {classes.map((item) => (
            <SelectItem key={item.value} value={item.value}>
              {item.label}
            </SelectItem>
          ))}
        </SelectGroup>
      </SelectContent>
    </Select>
  );
}

export const Closed: Story = {
  render: () => <Example open={false} />,
};

export const Open: Story = {
  render: () => <Example open />,
};

const resultSets = [
  { label: "Any result set", value: "any" },
  { label: "Tumour MONAI tumour detection 0.6.4, ONNX", value: "monai" },
  { label: "Cell InstanSeg v0.1.1, HoVer-NeXt PanNuke typer", value: "instanseg" },
];

export const LongNames: Story = {
  render: () => (
    <Select items={resultSets} defaultValue="any" defaultOpen>
      <SelectTrigger className="w-40" aria-label="Result set">
        <SelectValue />
      </SelectTrigger>
      <SelectContent align="start" alignItemWithTrigger={false}>
        {resultSets.map((item) => (
          <SelectItem key={item.value} value={item.value}>
            {item.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  ),
};
