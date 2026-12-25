const one = (name: string) => {
  if (name === "main") return "main";
  if (name.startsWith("[")) return name;
  if (name.startsWith("#")) return `[data-testid="${name.slice(1)}"]`;
  return `[data-tour="${name}"]`;
};

export const anchorSelectors = (anchor: string) => anchor.split("|").map(one);
