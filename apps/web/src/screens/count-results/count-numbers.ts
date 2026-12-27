import type { SlideState } from "@parfocal/api-client";

export const shareText = (share: number | null | undefined) =>
  share === null || share === undefined ? null : `${(share * 100).toFixed(1)}%`;

export function rangeText(low: number | null | undefined, high: number | null | undefined) {
  const from = shareText(low);
  const to = shareText(high);
  if (from === null || to === null || from === to) return null;
  return `${from} to ${to}`;
}

export const kappaText = (kappa: number | null | undefined) =>
  kappa === null || kappa === undefined ? null : kappa.toFixed(2);

export const cellsText = (cells: number) => cells.toLocaleString("en-GB");

export const waitingOn = (state: SlideState | undefined): string[] =>
  (state?.reviewers ?? [])
    .filter((reviewer) => reviewer.submitted_at === null)
    .map((reviewer) => reviewer.user_id);

export const submittedBy = (state: SlideState | undefined): string[] =>
  (state?.reviewers ?? [])
    .filter((reviewer) => reviewer.submitted_at !== null)
    .map((reviewer) => reviewer.user_id);

export const everyoneSubmitted = (state: SlideState | undefined) =>
  state !== undefined && state.reviewers.length > 0 && waitingOn(state).length === 0;
