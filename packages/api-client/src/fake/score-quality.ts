import type { GroupQuality, ScoreQuality } from "../generated/api.ts";

const steps = 101;
const bandEdges = [
  { band: "confident", lowest: 0.8 },
  { band: "likely", lowest: 0.55 },
  { band: "unsure", lowest: 0.4 },
  { band: "doubtful", lowest: 0 },
] as const;

const keptAt = (scores: number[]) =>
  Array.from({ length: steps }, (_, step) => scores.filter((score) => score >= step / 100).length);

const spread = (count: number, from: number, to: number) =>
  Array.from({ length: count }, (_, at) => from + ((to - from) * (at + 0.5)) / count);

const wilson = (right: number, judged: number) => {
  const z = 1.959964;
  const rate = right / judged;
  const scale = 1 + (z * z) / judged;
  const middle = (rate + (z * z) / (2 * judged)) / scale;
  const half =
    (z * Math.sqrt((rate * (1 - rate)) / judged + (z * z) / (4 * judged * judged))) / scale;
  return { low: Math.max(0, middle - half), high: Math.min(1, middle + half) };
};

export function scoredGroup(
  kind: "region" | "cell",
  className: string,
  right: number[],
  wrong: number[],
  missed: number,
): GroupQuality {
  const judged = right.length + wrong.length;
  const enough = judged >= 20;
  return {
    kind,
    class_name: className,
    judged,
    needed: 20,
    real: right.length + missed,
    kept_right: enough ? keptAt(right) : [],
    kept_wrong: enough ? keptAt(wrong) : [],
    bands: enough
      ? bandEdges.map(({ band, lowest }, at) => {
          const above = bandEdges[at - 1]?.lowest ?? 1.01;
          const within = (score: number) => score >= lowest && score < above;
          const good = right.filter(within).length;
          const every = good + wrong.filter(within).length;
          return {
            band,
            lowest,
            judged: every,
            right: good,
            share:
              every < 5
                ? null
                : {
                    value: good / every,
                    numerator: good,
                    denominator: every,
                    interval: wilson(good, every),
                  },
          };
        })
      : [],
  };
}

const tumorRight = [...spread(120, 0.8, 1), ...spread(38, 0.55, 0.8), ...spread(9, 0.4, 0.55)];
const tumorWrong = [...spread(6, 0.8, 0.95), ...spread(17, 0.55, 0.8), ...spread(14, 0.4, 0.55)];
const tooFew = scoredGroup("region", "Isolated cells", spread(2, 0.5, 0.9), [0.45], 0);

export const fakeScores = (): ScoreQuality => ({
  overall: [
    scoredGroup(
      "region",
      "all",
      [...tumorRight, ...spread(2, 0.5, 0.9)],
      [...tumorWrong, 0.45],
      21,
    ),
  ],
  classes: [tooFew, scoredGroup("region", "Tumor", tumorRight, tumorWrong, 21)],
  coverage: [
    { kind: "region", found: 412, judged: 207, left_out: 4, without_score: 0 },
    { kind: "cell", found: 0, judged: 0, left_out: 0, without_score: 0 },
  ],
});
