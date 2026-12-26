import { plural, t } from "@lingui/core/macro";
import type {
  BandQuality,
  Evaluation,
  GroupQuality,
  ScoreCoverage,
  TaskReportLayout,
} from "@parfocal/api-client";
import { withInterval } from "./numbers.ts";

export const steps = 100;
export const scoreBlockKind = "ai-scores";
const fallbackCutoff = 0.5;

export const stepOf = (cutoff: number) => Math.round(cutoff * steps);
export const cutoffText = (cutoff: number) => cutoff.toFixed(2);

export const cutoffOf = (
  chosen: number | null | undefined,
  evaluation: Evaluation | undefined,
): number => chosen ?? evaluation?.display.defaults?.score_cutoff ?? fallbackCutoff;

const count = (value: number) => value.toLocaleString("en-US");
const share = (part: number, whole: number) => `${Math.round((100 * part) / whole)}%`;

export const isRegion = (group: { kind: string }) => group.kind === "region";

export const objectsOf = (value: number, kind: string) =>
  kind === "region"
    ? `${count(value)} ${plural(value, { one: "region", other: "regions" })}`
    : `${count(value)} ${plural(value, { one: "cell", other: "cells" })}`;

export function leadLine(group: GroupQuality, cutoff: number): string {
  const right = group.kept_right[stepOf(cutoff)] ?? 0;
  const kept = right + (group.kept_wrong[stepOf(cutoff)] ?? 0);
  const names = isRegion(group) ? t`regions` : t`cells`;
  const lowest = cutoffText(cutoff);
  if (!kept) return t`The AI scored none of the judged ${names} ${lowest} or higher.`;
  const precision = share(right, kept);
  if (!group.real)
    return t`Keep only the ${names} the AI scores ${lowest} or higher: ${precision} of them are right. The reviewers confirmed and added none.`;
  const held = share(right, group.real);
  return t`Keep only the ${names} the AI scores ${lowest} or higher: ${precision} of them are right, and they still hold ${held} of the ${names} the reviewers confirmed or added.`;
}

export function coverageLine(row: ScoreCoverage | undefined): string {
  if (!row) return "";
  const every = row.judged + row.left_out + row.without_score;
  const judged = count(every);
  const found = objectsOf(row.found, row.kind);
  const unclear = objectsOf(row.left_out, row.kind);
  const unscored = objectsOf(row.without_score, row.kind);
  return [
    every < row.found
      ? t`Reviewers judged ${judged} of the ${found} the AI found, and these numbers are about those only.`
      : "",
    row.left_out ? t`${unclear} without a clear answer left out.` : "",
    row.without_score ? t`${unscored} without an AI score left out.` : "",
  ]
    .filter(Boolean)
    .join(" ");
}

export function tooFewLine(group: GroupQuality): string {
  const judged = objectsOf(group.judged, group.kind);
  const needed = group.needed ?? 20;
  return group.judged === 1
    ? t`${judged} has an AI score and a clear answer. It takes ${needed} to show how far the score can be trusted.`
    : t`${judged} have an AI score and a clear answer. It takes ${needed} to show how far the score can be trusted.`;
}

export function bandName(bands: readonly BandQuality[], at: number): string {
  const lowest = bands[at]?.lowest ?? 0;
  const from = cutoffText(lowest);
  if (at === 0) return t`${from} and higher`;
  const above = cutoffText(bands[at - 1]?.lowest ?? 1);
  return lowest === 0 ? t`Below ${above}` : t`${from} to ${above}`;
}

export const bandRows = (group: GroupQuality, decimals: number): string[][] =>
  group.bands.map((band, at) => [
    bandName(group.bands, at),
    count(band.judged),
    count(band.right),
    band.share
      ? withInterval(band.share.value, band.share.interval, decimals)
      : t`Fewer than 5 judged`,
  ]);

export const classRows = (groups: readonly GroupQuality[], cutoff: number): string[][] =>
  groups.map((group) => {
    const judged = count(group.judged);
    const needed = group.needed ?? 20;
    if (!group.kept_right.length)
      return [group.class_name, judged, t`Fewer than ${needed} judged`, ""];
    const right = group.kept_right[stepOf(cutoff)] ?? 0;
    const kept = right + (group.kept_wrong[stepOf(cutoff)] ?? 0);
    return [
      group.class_name,
      judged,
      kept ? share(right, kept) : t`None kept`,
      group.real ? share(right, group.real) : t`None confirmed`,
    ];
  });

export type CurvePoint = { step: number; value: number };

export const precisionPoints = (group: GroupQuality): CurvePoint[] =>
  group.kept_right.flatMap((right, step) => {
    const kept = right + (group.kept_wrong[step] ?? 0);
    return kept ? [{ step, value: right / kept }] : [];
  });

export const sensitivityPoints = (group: GroupQuality): CurvePoint[] =>
  group.real ? group.kept_right.map((right, step) => ({ step, value: right / group.real })) : [];

type LayoutBlocks = TaskReportLayout["blocks"];

export function withCutoff(blocks: LayoutBlocks, title: string, cutoff: number | null) {
  if (blocks.some((block) => block.kind === scoreBlockKind))
    return blocks.map((block) => (block.kind === scoreBlockKind ? { ...block, cutoff } : block));
  return [...blocks, { kind: scoreBlockKind, title, cutoff } as LayoutBlocks[number]];
}
