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
const fewest = 5;

function share(part: number, whole: number): string {
  const shown = Math.round((100 * part) / whole);
  if (part < whole && shown === 100) return ">99%";
  return part && shown === 0 ? "<1%" : `${shown}%`;
}

function saidShare(part: number, whole: number): string {
  const shown = share(part, whole);
  if (shown === ">99%") return t`over 99%`;
  return shown === "<1%" ? t`under 1%` : shown;
}

export const isRegion = (group: { kind: string }) => group.kind === "region";

export const objectsOf = (value: number, kind: string) =>
  kind === "region"
    ? `${count(value)} ${plural(value, { one: "region", other: "regions" })}`
    : `${count(value)} ${plural(value, { one: "cell", other: "cells" })}`;

export function leadLine(group: GroupQuality, cutoff: number): string {
  const at = stepOf(cutoff);
  const right = group.kept_right[at] ?? 0;
  const kept = right + (group.kept_wrong[at] ?? 0);
  const names = isRegion(group) ? t`regions` : t`cells`;
  const lowest = cutoffText(cutoff);
  const level = at === steps ? lowest : t`${lowest} or higher`;
  if (!kept) return t`The AI scored none of the judged ${names} ${level}.`;
  if (kept < fewest)
    return kept === 1
      ? t`Only 1 of the judged ${names} has an AI score of ${level}. That is too few for a percentage.`
      : t`Only ${kept} of the judged ${names} have an AI score of ${level}. That is too few for a percentage.`;
  const opening = at
    ? t`Keep only the ${names} the AI scores ${level}:`
    : t`Keep every one of the ${names} the AI scored:`;
  if (!right)
    return group.real
      ? t`${opening} none of them are right.`
      : t`${opening} none of them are right. The reviewers confirmed and added no ${names}.`;
  const precision = right === kept ? t`all` : saidShare(right, kept);
  const part = saidShare(right, group.real);
  const held = right === group.real ? t`all` : t`${part} of all`;
  return t`${opening} ${precision} of them are right, and ${held} ${names} the reviewers confirmed or added are kept.`;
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
    row.left_out === 1 ? t`${unclear} without a clear answer is left out.` : "",
    row.left_out > 1 ? t`${unclear} without a clear answer are left out.` : "",
    row.without_score === 1 ? t`${unscored} without an AI score is left out.` : "",
    row.without_score > 1 ? t`${unscored} without an AI score are left out.` : "",
  ]
    .filter(Boolean)
    .join(" ");
}

export function tooFewLine(group: GroupQuality): string {
  const judged = objectsOf(group.judged, group.kind);
  const needed = group.needed ?? 20;
  if (!group.judged)
    return isRegion(group)
      ? t`No region has an AI score and a clear answer. It takes ${needed} to show how far the score can be trusted.`
      : t`No cell has an AI score and a clear answer. It takes ${needed} to show how far the score can be trusted.`;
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
      : band.judged
        ? t`Fewer than 5 judged`
        : t`None judged`,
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
