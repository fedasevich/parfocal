import { HttpResponse, http, type RequestHandler } from "msw";

const greyPixel = Uint8Array.from(
  atob(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAAAAAA6fptVAAAACklEQVR4nGNgAAAAAgABSK+kcQAAAABJRU5ErkJggg==",
  ),
  (char) => char.charCodeAt(0),
);

const hasHeatmap = (setId: string) =>
  (globalThis as { __parfocalFake?: { heatmaps?: Record<string, unknown> } }).__parfocalFake
    ?.heatmaps?.[setId] !== undefined;

const about = (setId: string) => ({
  model: "Fake model",
  model_version: "1.0",
  slide: "fake-slide",
  run_date: "2026-10-01T09:00:00+00:00",
  result_set_id: setId,
});

const disposition = (setId: string, suffix: string) => ({
  "Content-Disposition": `attachment; filename="fake-slide-${setId.slice(-4)}.${suffix}"`,
});

const geojson = (setId: string) =>
  JSON.stringify({
    type: "FeatureCollection",
    properties: about(setId),
    features: [
      {
        type: "Feature",
        geometry: {
          type: "Polygon",
          coordinates: [
            [
              [0, 0],
              [8, 0],
              [8, 8],
              [0, 0],
            ],
          ],
        },
        properties: {
          objectType: "detection",
          name: "C1",
          kind: "cell",
          classification: { name: "Tumor", color: [220, 60, 60] },
          measurements: { Confidence: 0.9 },
        },
      },
    ],
  });

const csv = (setId: string) =>
  `# Parfocal result set, model Fake model 1.0, slide fake-slide, run 2026-10-01, id ${setId}\nid,kind,x,y,class,confidence\nC1,cell,4.00,4.00,Tumor,0.9\n`;

export const resultSetDownloadHandlers = (): RequestHandler[] => [
  http.get<{ resultSetId: string }>(
    "*/api/result-sets/:resultSetId/download",
    ({ params, request }) => {
      const format = new URL(request.url).searchParams.get("format") ?? "geojson";
      const setId = params.resultSetId;
      if (format === "png") {
        if (!hasHeatmap(setId)) {
          return HttpResponse.json(
            { type: "no-heatmap", code: "no-heatmap", title: "No heatmap", status: 404 },
            { status: 404 },
          );
        }
        return new HttpResponse(greyPixel, {
          headers: { "Content-Type": "image/png", ...disposition(setId, "png") },
        });
      }
      if (format === "csv") {
        return new HttpResponse(csv(setId), {
          headers: { "Content-Type": "text/csv; charset=utf-8", ...disposition(setId, "csv") },
        });
      }
      return new HttpResponse(geojson(setId), {
        headers: { "Content-Type": "application/geo+json", ...disposition(setId, "geojson") },
      });
    },
  ),
];
