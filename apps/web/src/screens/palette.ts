const projectColours = [
  "#f87171",
  "#fb923c",
  "#fbbf24",
  "#a3e635",
  "#4ade80",
  "#2dd4bf",
  "#22d3ee",
  "#60a5fa",
  "#818cf8",
  "#c084fc",
  "#e879f9",
  "#f472b6",
];

const pick = (colours: string[], index: number) =>
  colours[((index % colours.length) + colours.length) % colours.length] ?? "#64748b";

export const projectColour = (index: number) => pick(projectColours, index);
