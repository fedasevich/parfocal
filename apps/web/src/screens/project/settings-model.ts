import type { ProjectRole } from "@parfocal/api-client";

export const roleText: Record<ProjectRole, string> = {
  owner: "Owner",
  reviewer: "Reviewer",
  viewer: "Viewer",
};

export const matchLimits = {
  iou: { min: 0.05, max: 1, step: 0.05 },
  distance: { min: 0.5, max: 50, step: 0.5 },
} as const;
