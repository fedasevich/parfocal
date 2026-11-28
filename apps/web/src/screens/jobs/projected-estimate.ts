import type { EstimateArea, ProjectModel, SlideEstimate } from "@parfocal/api-client";
import { formatClock } from "../format.ts";
import type { RunEstimate } from "./model.ts";

type KnownEstimate = SlideEstimate & { minutes: number; dollars: number };

const isKnown = (item: SlideEstimate): item is KnownEstimate =>
  item.minutes !== null && item.dollars !== null;

export const dollars = (amount: number) =>
  amount < 0.01 ? "under $0.01" : `$${amount.toFixed(2)}`;

const gaps = [
  "no-scale",
  "no-tumor-map",
  "no-tumor-area",
  "no-area-tissue",
  "no-tissue-mask",
  "no-rate",
] as const;

const gapLines: Record<(typeof gaps)[number], string> = {
  "no-scale": "This slide states no scale, so the cell run cannot start on it.",
  "no-tumor-map":
    "A picked slide has no finished tumor map yet, so it has no tumor areas. Make tumor regions first, draw an area on the slide, or run the whole slide.",
  "no-tumor-area":
    "The tumor map flags no tumor area on a picked slide, so there is nothing to run there. Draw an area on the slide or run the whole slide.",
  "no-area-tissue": "The chosen area holds no tissue, so the run has nothing to do.",
  "no-tissue-mask": "The tissue of this slide is not measured yet, so time and cost show later.",
  "no-rate": "This model has no measured rate yet, so time and cost are not known.",
};

const basisLines: Record<EstimateArea, string> = {
  slide: "Projected from the slide's tissue area at the rate of the one L4 run measured so far.",
  "tumor-areas":
    "Projected from the tiles that hold tissue inside the tumor areas, at the time per tile of the one L4 whole slide run measured so far. The run reads each of those tiles whole and keeps only the cells inside the areas.",
  box: "Projected from the tiles that hold tissue inside the drawn area, at the time per tile of the one L4 whole slide run measured so far. The run reads each of those tiles whole and keeps only the cells inside the area.",
};

const gapLine = (estimates: SlideEstimate[] | undefined, title: string) => {
  const found = gaps.find((gap) => (estimates ?? []).some((item) => item.unknown_because === gap));
  return found
    ? gapLines[found]
    : `${title} takes as long as the slide has tissue. Time and cost show once the tissue of each picked slide is measured.`;
};

export function projectedEstimate(
  model: ProjectModel,
  count: number,
  estimates: SlideEstimate[] | undefined,
  now: Date,
  queue: string,
  area: EstimateArea = "slide",
): RunEstimate {
  const known = (estimates ?? []).filter(isKnown);
  if (count === 0 || known.length < count) {
    return {
      total: null,
      doneAround: null,
      cost: null,
      perSlide: gapLine(estimates, model.title),
    };
  }
  const minutes = known.map((item) => item.minutes);
  const total = minutes.reduce((sum, value) => sum + value, 0);
  const least = Math.min(...minutes);
  const most = Math.max(...minutes);
  const range = least === most ? `${least}` : `${least} to ${most}`;
  const projected = known.some((item) => item.projected);
  const basis = projected ? basisLines[area] : "From earlier runs of this model.";
  const wait = model.queue_minutes + model.start_minutes;
  const start =
    model.start_minutes > 0
      ? ` About ${model.start_minutes} min of the total is waiting for a GPU to start.`
      : "";
  return {
    total: total + model.start_minutes,
    doneAround: formatClock(new Date(now.getTime() + (total + wait) * 60000)),
    cost: dollars(known.reduce((sum, item) => sum + item.dollars, 0)),
    perSlide: `About ${range} min a slide on the ${model.server}. ${queue} ${basis}${start}`,
  };
}
