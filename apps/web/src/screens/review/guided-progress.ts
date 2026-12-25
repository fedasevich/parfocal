import type { Count } from "./decision-style.ts";

export const dotStateWord = (value: Count | undefined, skipped: boolean): string => {
  if (value === "unsure") return "not sure";
  if (value) return value;
  return skipped ? "skipped, still open" : "not answered yet";
};
