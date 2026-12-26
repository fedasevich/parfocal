import { plural, t } from "@lingui/core/macro";
import type {
  BandQuality,
  Evaluation,
  GroupQuality,
  ScoreCoverage,
  TaskReportLayout,
} from "@parfocal/api-client";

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
const exact = 1e-9;

type RateInterval = { low: number; high: number } | null | undefined;

export function percentOf(value: number): string {
  const shown = Math.round(100 * value);
  if (value < 1 - exact && shown === 100) return t`over 99%`;
  return value > exact && shown === 0 ? t`under 1%` : `${shown}%`;
}

export function finePercentOf(value: number): string {
  if (value <= exact || value >= 1 - exact) return percentOf(value);
  if (value > 0.01 && value < 0.99) return percentOf(value);
  return `${Math.min(99.9, Math.max(0.1, Math.round(1000 * value) / 10)).toFixed(1)}%`;
}

const share = (part: number, whole: number) => percentOf(part / whole);

function spanned({ value, interval }: { value: number; interval?: RateInterval }): string {
  if (!interval) return percentOf(value);
  const low = finePercentOf(interval.low);
  const high = finePercentOf(interval.high);
  return t`${finePercentOf(value)} (${low} to ${high})`;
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
  if (!kept) return t`None of the judged ${names} has an AI score of ${level}.`;
  if (kept === 1) {
    const name = isRegion(group) ? t`region` : t`cell`;
    return t`Only 1 judged ${name} has an AI score of ${level}. That is too few for a percentage.`;
  }
  if (kept < fewest)
    return t`Only ${kept} judged ${names} have an AI score of ${level}. That is too few for a percentage.`;
  const every = count(kept);
  if (!right) {
    const none = at
      ? t`None of the ${every} judged ${names} the AI scores ${level} is right.`
      : t`None of the ${every} judged ${names} is right.`;
    return group.real ? none : `${none} ${t`The reviewers confirmed and added no ${names}.`}`;
  }
  const held = share(right, group.real);
  const holds =
    right === group.real
      ? t`They hold all ${names} the reviewers confirmed or added.`
      : t`They hold ${held} of the ${names} the reviewers confirmed or added.`;
  return `${rightLine(at, right, kept, names, level)} ${holds}`;
}

function rightLine(at: number, right: number, kept: number, names: string, level: string) {
  const every = count(kept);
  if (right === kept)
    return at
      ? t`Every one of the ${every} judged ${names} the AI scores ${level} is right.`
      : t`Every one of the ${every} judged ${names} is right.`;
  const part = share(right, kept);
  return at
    ? t`Of the ${names} the AI scores ${level}, ${part} are right.`
    : t`Of all ${names} the AI scored, ${part} are right.`;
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
  const needed = group.needed ?? 20;
  const names = isRegion(group) ? t`regions` : t`cells`;
  const name = isRegion(group) ? t`region` : t`cell`;
  const judged = group.judged ? objectsOf(group.judged, group.kind) : t`No ${name}`;
  const takes = t`It takes ${needed} such ${names} to show how far the score can be trusted.`;
  return group.judged > 1
    ? `${t`${judged} have an AI score and a clear answer.`} ${takes}`
    : `${t`${judged} has an AI score and a clear answer.`} ${takes}`;
}

export function bandName(bands: readonly BandQuality[], at: number): string {
  const lowest = bands[at]?.lowest ?? 0;
  const from = cutoffText(lowest);
  if (at === 0) return t`${from} and higher`;
  const above = cutoffText(bands[at - 1]?.lowest ?? 1);
  return lowest === 0 ? t`Below ${above}` : t`${from} to ${above}`;
}

export const bandRows = (group: GroupQuality): string[][] =>
  group.bands.map((band, at) => [
    bandName(group.bands, at),
    count(band.judged),
    count(band.right),
    band.share
      ? spanned({ value: band.share.value ?? 0, interval: band.share.interval })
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
      kept >= fewest ? share(right, kept) : kept ? t`Fewer than 5 kept` : t`None kept`,
      group.real ? share(right, group.real) : t`None confirmed`,
    ];
  });

export type CurvePoint = { step: number; value: number };

export const precisionPoints = (group: GroupQuality): CurvePoint[] =>
  group.kept_right.flatMap((right, step) => {
    const kept = right + (group.kept_wrong[step] ?? 0);
    return kept >= fewest ? [{ step, value: right / kept }] : [];
  });

export const sensitivityPoints = (group: GroupQuality): CurvePoint[] =>
  group.real
    ? precisionPoints(group).map(({ step }) => ({
        step,
        value: (group.kept_right[step] ?? 0) / group.real,
      }))
    : [];

type LayoutBlocks = TaskReportLayout["blocks"];

export function withCutoff(blocks: LayoutBlocks, title: string, cutoff: number | null) {
  if (blocks.some((block) => block.kind === scoreBlockKind))
    return blocks.map((block) => (block.kind === scoreBlockKind ? { ...block, cutoff } : block));
  return [...blocks, { kind: scoreBlockKind, title, cutoff } as LayoutBlocks[number]];
}
