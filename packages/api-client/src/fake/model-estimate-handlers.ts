import { HttpResponse, http, type RequestHandler } from "msw";
import type { SlideEstimate } from "../generated/api.ts";
import { toSlideRef } from "./scenario-jobs.ts";

const secondsPerMm2 = 150.1;
const dollarsPerSecond = 0.0178 / 94.9;
const estimatedModel = "pathosam-hovernext";

const tissueOf = (slideId: string): number => {
  const sum = slideId.split("").reduce((total, char) => total + char.charCodeAt(0), 0);
  return 20 + (sum % 41);
};

const noScaleLabel = "A2 · H&E";

const tumorShare = 5;

const noTumorAreaLabel = "A1 · H&E";

const estimateOf = (slideId: string, model: string, area: string | null): SlideEstimate => {
  if (model === estimatedModel && toSlideRef(slideId)?.label === noScaleLabel) {
    return {
      slide_id: slideId,
      tissue_mm2: null,
      minutes: null,
      dollars: null,
      projected: true,
      unknown_because: "no-scale",
    };
  }
  if (
    model === estimatedModel &&
    area === "tumor-areas" &&
    toSlideRef(slideId)?.label === noTumorAreaLabel
  ) {
    return {
      slide_id: slideId,
      tissue_mm2: null,
      minutes: null,
      dollars: null,
      projected: true,
      unknown_because: "no-tumor-area",
    };
  }
  if (model !== estimatedModel) {
    return { slide_id: slideId, tissue_mm2: null, minutes: null, dollars: null, projected: true };
  }
  const whole = tissueOf(slideId);
  const tissue = area === "tumor-areas" ? Math.max(1, Math.round(whole / tumorShare)) : whole;
  const seconds = tissue * secondsPerMm2;
  return {
    slide_id: slideId,
    tissue_mm2: tissue,
    minutes: Math.ceil(seconds / 60),
    dollars: Math.round(seconds * dollarsPerSecond * 10000) / 10000,
    projected: true,
  };
};

export const modelEstimateHandlers = (): RequestHandler[] => [
  http.get("*/api/projects/:projectId/models/:modelName/estimates", ({ params, request }) => {
    const search = new URL(request.url).searchParams;
    const area = search.get("area");
    return HttpResponse.json(
      search.getAll("slide_id").map((id) => estimateOf(id, String(params.modelName), area)),
    );
  }),
];
