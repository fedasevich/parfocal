import type { SlideDraft } from "./slide-edits.ts";

export const folderNameMax = 100;

export type FolderNameIssue = "empty" | "tilde" | "too-long" | "taken";

export function folderNameIssue(
  name: string,
  otherNames: readonly string[],
  currentName: string,
): FolderNameIssue | null {
  const trimmed = name.trim();
  if (trimmed === "") return "empty";
  if (trimmed === "~") return "tilde";
  if (trimmed.length > folderNameMax) return "too-long";
  if (trimmed !== currentName && otherNames.includes(trimmed)) return "taken";
  return null;
}

export type SlideCountBucket = "none" | "one" | "many";

export function slideCountBucket(count: number): SlideCountBucket {
  if (count <= 0) return "none";
  if (count === 1) return "one";
  return "many";
}

export type LooseSlideIssue = "label-empty" | "label-taken" | "stain-empty";

export function looseSlideIssues(
  draft: SlideDraft,
  otherLabels: readonly string[],
): LooseSlideIssue[] {
  const issues: LooseSlideIssue[] = [];
  const label = draft.label.trim();
  if (label === "") issues.push("label-empty");
  else if (otherLabels.some((other) => other.trim() === label)) issues.push("label-taken");
  if (draft.stain.trim() === "") issues.push("stain-empty");
  return issues;
}
