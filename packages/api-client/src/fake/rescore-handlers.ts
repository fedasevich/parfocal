import { HttpResponse, http, type RequestHandler } from "msw";
import type { ClassMetrics, Rescore, RescoreClass, RescoreDraft } from "../generated/api.ts";
import { toTaskEvaluation } from "./adjudication-handlers.ts";
import { people } from "./scenario.ts";

const originalName = "HoVer-NeXt";

const rescores = new Map<string, Rescore[]>();

const rate = (numerator: number, denominator: number) => ({
  value: denominator === 0 ? null : numerator / denominator,
  numerator,
  denominator,
});

function scored(original: ClassMetrics): RescoreClass {
  const truePositives = original.true_positives + 1;
  const falsePositives = Math.max(0, original.false_positives - 1);
  const falseNegatives = Math.max(0, original.false_negatives - 1);
  return {
    kind: original.kind,
    class_name: original.class_name,
    true_positives: truePositives,
    false_positives: falsePositives,
    false_negatives: falseNegatives,
    precision: rate(truePositives, truePositives + falsePositives),
    recall: rate(truePositives, truePositives + falseNegatives),
    f1: (2 * truePositives) / (2 * truePositives + falsePositives + falseNegatives),
  };
}

export function rescoresOf(taskId: string): Rescore[] {
  return [...(rescores.get(taskId) ?? [])].reverse();
}

export function rescoreHandlers(): RequestHandler[] {
  return [
    http.get("*/api/review-tasks/:taskId/rescores", ({ params }) =>
      HttpResponse.json(rescoresOf(String(params.taskId))),
    ),
    http.get("*/api/review-tasks/:taskId/rescores/:number", ({ params }) => {
      const found = rescoresOf(String(params.taskId)).find(
        (entry) => entry.number === Number(params.number),
      );
      return found
        ? HttpResponse.json(found)
        : HttpResponse.json(
            { type: "about:blank", title: "Re-score not found", status: 404, code: "not-found" },
            { status: 404, headers: { "content-type": "application/problem+json" } },
          );
    }),
    http.post("*/api/review-tasks/:taskId/rescores", async ({ params, request }) => {
      const taskId = String(params.taskId);
      const draft = (await request.json()) as RescoreDraft;
      const evaluation = toTaskEvaluation(taskId);
      const existing = rescores.get(taskId) ?? [];
      const made: Rescore = {
        number: existing.length + 1,
        task_id: taskId,
        note: draft.note ?? "",
        result_set_name: "PathoSAM + HoVer-NeXt",
        model_version: "v1.2",
        original_name: originalName,
        match_iou: 0.5,
        match_distance_um: 4,
        task_version: 1,
        final_build: 1,
        slides: draft.result_set_ids.length,
        scores: evaluation.classes.map(scored),
        original: evaluation.classes,
        created_by_user_id: people.DH.id,
        created_at: new Date().toISOString(),
      };
      rescores.set(taskId, [...existing, made]);
      return HttpResponse.json(made, { status: 201 });
    }),
  ];
}
