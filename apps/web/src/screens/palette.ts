export const projectPalette = [
  { index: 0, colour: "#f87171", name: "Red" },
  { index: 1, colour: "#fb923c", name: "Orange" },
  { index: 2, colour: "#fbbf24", name: "Amber" },
  { index: 3, colour: "#a3e635", name: "Lime" },
  { index: 4, colour: "#4ade80", name: "Green" },
  { index: 5, colour: "#2dd4bf", name: "Teal" },
  { index: 6, colour: "#22d3ee", name: "Cyan" },
  { index: 7, colour: "#60a5fa", name: "Blue" },
  { index: 8, colour: "#818cf8", name: "Indigo" },
  { index: 9, colour: "#c084fc", name: "Purple" },
  { index: 10, colour: "#e879f9", name: "Fuchsia" },
  { index: 11, colour: "#f472b6", name: "Pink" },
] as const;

const projectColours = projectPalette.map((item) => item.colour);

const pick = (colours: readonly string[], index: number) =>
  colours[((index % colours.length) + colours.length) % colours.length] ?? "#64748b";

export const projectColour = (index: number) => pick(projectColours, index);
