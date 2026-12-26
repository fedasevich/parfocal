import { HttpResponse, http, type RequestHandler } from "msw";
import type { RegionMeasurement, RegionMeasurements } from "../generated/api.ts";
import { hidesResultSetFrom } from "./review-decisions.ts";
import { reviewTasks, slides } from "./scenario.ts";
import { placedReviewObjects } from "./scenario-review.ts";
import { toReviewTaskDetail } from "./work-handlers.ts";

const problem = (status: number, code: string, title: string) =>
  HttpResponse.json(
    { status, code, title },
    { status, headers: { "content-type": "application/problem+json" } },
  );

const classes = [
  { name: "Tumor", colour: "#d1495b" },
  { name: "Immune", colour: "#2e86ab" },
];

const boxOf = (outline: readonly number[]) => {
  const xs = outline.filter((_, at) => at % 2 === 0);
  const ys = outline.filter((_, at) => at % 2 === 1);
  const [x, y] = [Math.min(...xs), Math.min(...ys)];
  return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
};

const shapes = placedReviewObjects
  .filter((item) => item.kind === "region")
  .map((item, at) => {
    const area = Number((0.4 * (item.sizeMm ?? 1) ** 2).toFixed(4));
    return {
      area,
      tumor: Math.round(area * (900 + 160 * at)),
      other: Math.round(area * (420 - 60 * at)),
      ...boxOf(item.outline ?? [0, 0, 1, 1]),
    };
  });

const perMm2 = (cells: number, area: number) => Math.round((100 * cells) / area) / 100;

const regionOf = (shape: (typeof shapes)[number], at: number): RegionMeasurement => {
  const cells = shape.tumor + shape.other;
  const kind = classes[0];
  return {
    object: `T${at + 1}`,
    number: at + 1,
    class_name: kind?.name ?? null,
    colour: kind?.colour ?? null,
    area_mm2: shape.area,
    cells,
    cells_by_class: [shape.tumor, shape.other],
    cells_per_mm2: perMm2(cells, shape.area),
    x: shape.x,
    y: shape.y,
    width: shape.width,
    height: shape.height,
  };
};

const totalOf = (regions: readonly RegionMeasurement[]) => {
  const area = regions.reduce((sum, row) => sum + (row.area_mm2 ?? 0), 0);
  const cells = regions.reduce((sum, row) => sum + (row.cells ?? 0), 0);
  return {
    area_mm2: Number(area.toFixed(6)),
    cells,
    cells_by_class: classes.map((_, at) =>
      regions.reduce((sum, row) => sum + (row.cells_by_class[at] ?? 0), 0),
    ),
    cells_per_mm2: perMm2(cells, area),
  };
};

function fakeRegionMeasurements(
  slides: readonly { id: string; label: string; resultSetId: string }[],
): RegionMeasurements {
  const regions = shapes.map(regionOf);
  const measured = slides.map((slide) => ({
    slide_id: slide.id,
    slide_label: slide.label,
    result_set_id: slide.resultSetId,
    pixel_size_known: true,
    regions,
    total: totalOf(regions),
  }));
  return {
    classes,
    slides: measured,
    total: totalOf(measured.flatMap((slide) => slide.regions)),
  };
}

const regionCsv = () =>
  new HttpResponse("slide,region,area_mm2,cells\nA1,T1,0.420000,798\n", {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="regions.csv"',
    },
  });

export function regionMeasurementHandlers(): RequestHandler[] {
  return [
    http.get<{ resultSetId: string }>(
      "*/api/result-sets/:resultSetId/region-measurements",
      ({ params, request }) =>
        hidesResultSetFrom(request, params.resultSetId)
          ? problem(403, "ai-hidden", "The AI stays hidden until you record your first read")
          : HttpResponse.json(
              fakeRegionMeasurements([
                { id: params.resultSetId, label: "A1", resultSetId: params.resultSetId },
              ]),
            ),
    ),
    http.get<{ resultSetId: string }>(
      "*/api/result-sets/:resultSetId/region-measurements.csv",
      () => regionCsv(),
    ),
    http.get<{ taskId: string }>("*/api/review-tasks/:taskId/region-measurements", ({ params }) => {
      const task = reviewTasks.find((item) => item.id === params.taskId);
      if (task === undefined) return problem(404, "not-found", "No such task");
      return HttpResponse.json(
        fakeRegionMeasurements(
          toReviewTaskDetail(task).slides.map((slide) => ({
            id: slide.slide_id,
            label: slides.find((item) => item.id === slide.slide_id)?.label ?? "Slide",
            resultSetId: slide.result_set_id ?? slide.slide_id,
          })),
        ),
      );
    }),
    http.get<{ taskId: string }>("*/api/review-tasks/:taskId/region-measurements.csv", () =>
      regionCsv(),
    ),
  ];
}
