import { HttpResponse, http, type RequestHandler } from "msw";
import type { Evaluation, EvaluationVersionEntry } from "../generated/api.ts";
import { toTaskEvaluation } from "./adjudication-handlers.ts";
import { queueState } from "./queue-scene.ts";
import { people, reviewTasks } from "./scenario.ts";
import { queueTask, signature } from "./scenario-adjudication.ts";

const secondSignedAt = "2026-10-20T10:00:00+02:00";
export const signedAtOf = (version: number) => (version === 1 ? signature.at : secondSignedAt);

const earlierKappaShift = 0.07;

const mediaTypes: Record<string, string> = {
  "report.pdf": "application/pdf",
  "report.docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "report.html": "text/html; charset=utf-8",
};

const isQueueTask = (taskId: string) =>
  reviewTasks.some((task) => task.id === taskId && task.code === queueTask);

export function versionsOf(taskId: string): EvaluationVersionEntry[] {
  if (!isQueueTask(taskId)) return [];
  const { signedVersions, nextVersion } = queueState();
  const entries: EvaluationVersionEntry[] = [];
  if (signedVersions >= 1) {
    entries.push({
      version: 1,
      reason: "",
      started_at: signature.at,
      started_by_user_id: people.DH.id,
      signed_at: signature.at,
      signed_by_user_id: people.DH.id,
      checksum: signature.checksum,
      signed: true,
      latest: signedVersions === 1,
    });
  }
  if (nextVersion !== null) {
    const signed = signedVersions >= 2;
    entries.unshift({
      version: 2,
      reason: nextVersion.reason,
      started_at: nextVersion.at,
      started_by_user_id: people.DH.id,
      signed_at: signed ? secondSignedAt : null,
      signed_by_user_id: signed ? people.DH.id : null,
      checksum: signed ? "sha256:5b2e…c4d1" : null,
      signed,
      latest: signed,
    });
  }
  return entries;
}

export function storedEvaluation(taskId: string, version: number): Evaluation | null {
  const found = versionsOf(taskId).find((entry) => entry.version === version && entry.signed);
  if (found === undefined) return null;
  const live = toTaskEvaluation(taskId);
  if (found.latest) return live;
  return {
    ...live,
    mean_kappa: live.mean_kappa === null ? null : live.mean_kappa - earlierKappaShift,
  };
}

const notFound = () =>
  HttpResponse.json(
    { type: "about:blank", title: "Evaluation version not found", status: 404, code: "not-found" },
    { status: 404, headers: { "content-type": "application/problem+json" } },
  );

export function evaluationVersionHandlers(): RequestHandler[] {
  return [
    http.get("*/api/review-tasks/:taskId/evaluation-versions", ({ params }) =>
      HttpResponse.json(versionsOf(String(params.taskId))),
    ),
    http.get("*/api/review-tasks/:taskId/evaluation-versions/:version", ({ params }) => {
      const stored = storedEvaluation(String(params.taskId), Number(params.version));
      return stored === null ? notFound() : HttpResponse.json(stored);
    }),
    http.get(
      "*/api/review-tasks/:taskId/evaluation-versions/:version/exports/:kind",
      ({ params }) => {
        const version = Number(params.version);
        if (storedEvaluation(String(params.taskId), version) === null) return notFound();
        const kind = String(params.kind);
        return HttpResponse.text(
          kind === "report.html"
            ? `<!DOCTYPE html><html><body>Evaluation report v${version}</body></html>`
            : `fake evaluation report v${version}`,
          {
            headers: {
              "content-type": mediaTypes[kind] ?? "application/octet-stream",
              "content-disposition": `attachment; filename="evaluation_v${version}_${kind}"`,
            },
          },
        );
      },
    ),
  ];
}
