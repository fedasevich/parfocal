import { HttpResponse, http, type RequestHandler } from "msw";
import { type LayoutBlock, type LayoutFormat, reportPages } from "../draft/report-layout.ts";
import { toEvaluationReport } from "./adjudication-handlers.ts";
import { countTaskOf } from "./count-store.ts";
import { finishedSlidesOf } from "./count-task-handlers.ts";
import { toProjectReviewTasks } from "./project-handlers.ts";
import { listedStudyTemplates } from "./task-handlers.ts";

const sizes: Record<string, [number, number]> = { a4: [595, 842], letter: [612, 792] };
const PREVIEW_PAGES = 4;
const emptyPdf = "%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n";

type PreviewDraft = { name: string; blocks: LayoutBlock[]; format?: LayoutFormat };

const comparedWith = (projectId: string, blocks: LayoutBlock[]) => {
  const tasks = toProjectReviewTasks(projectId);
  return blocks.flatMap((block) => {
    const taskId = (block as { task_id?: string | null }).task_id;
    const task = block.kind === "comparison" ? tasks.find((item) => item.id === taskId) : undefined;
    return task ? [`Compared with ${task.code}`] : [];
  });
};

const svgPage = (
  title: string,
  page: number,
  pages: number,
  format: LayoutFormat,
  lines: string[],
) => {
  const [short, long] = sizes[format.paper ?? "a4"] ?? [595, 842];
  const landscape = format.orientation === "landscape";
  const width = landscape ? long : short;
  const height = landscape ? short : long;
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">`,
    `<rect width="${width}" height="${height}" fill="#ffffff"/>`,
    `<text x="57" y="80" font-size="22" font-family="sans-serif">${title}</text>`,
    ...lines.map(
      (line, index) =>
        `<text x="57" y="${112 + index * 18}" font-size="12" font-family="sans-serif">${line}</text>`,
    ),
    `<text x="57" y="${height - 40}" font-size="10" font-family="sans-serif">${page} / ${pages}</text>`,
    "</svg>",
  ].join("");
};

const previewOf = (
  fileName: string,
  title: string,
  blocks: LayoutBlock[],
  format: LayoutFormat,
  lines: string[] = [],
) => {
  const count = Math.max(1, reportPages(blocks, format).length);
  return {
    title,
    file_name: fileName,
    paper: format.paper ?? "a4",
    orientation: format.orientation ?? "portrait",
    page_count: count,
    sample: false,
    pages: Array.from({ length: count }, (_, index) =>
      svgPage(title, index + 1, count, format, index === 0 ? lines : []),
    ),
  };
};

const countPreview = async (taskId: string) => {
  const task = countTaskOf(taskId);
  if (task === undefined) return undefined;
  const slides = await finishedSlidesOf(taskId);
  const lines = slides.flatMap(({ counts }, at) =>
    counts.length === 0
      ? [`Slide ${at + 1}: not submitted yet`]
      : counts.map((item) =>
          item.positive_share == null
            ? `Slide ${at + 1}: not countable`
            : `Slide ${at + 1}: ${(100 * item.positive_share).toFixed(1)}%`,
        ),
  );
  const title = `${task.code} counting report`;
  return { ...previewOf(`${task.code}_count_report.pdf`, title, [], {}, lines), offset: 0 };
};

const safeStem = (name: string) =>
  name
    .replace(/[^A-Za-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .concat("") || "template";

const arranged = new Map<string, { blocks: LayoutBlock[]; format: LayoutFormat }>();

const layoutOf = (taskId: string) => {
  const own = arranged.get(taskId);
  if (own) return { ...own, own: true };
  const template = toEvaluationReport(taskId).template;
  return { blocks: template.blocks, format: template.format, own: false };
};

export function reportPreviewHandlers(): RequestHandler[] {
  return [
    http.get<{ taskId: string }>("*/api/review-tasks/:taskId/report-layout", ({ params }) =>
      HttpResponse.json(layoutOf(params.taskId)),
    ),
    http.put<{ taskId: string }>(
      "*/api/review-tasks/:taskId/report-layout",
      async ({ params, request }) => {
        const body = (await request.json()) as { blocks: LayoutBlock[]; format?: LayoutFormat };
        arranged.set(params.taskId, { blocks: body.blocks, format: body.format ?? {} });
        return HttpResponse.json(layoutOf(params.taskId));
      },
    ),
    http.get<{ taskId: string }>(
      "*/api/review-tasks/:taskId/evaluation/preview",
      async ({ params, request }) => {
        const counted = await countPreview(params.taskId);
        if (counted) return HttpResponse.json(counted);
        const report = toEvaluationReport(params.taskId);
        const search = new URL(request.url).searchParams;
        const offset = Number(search.get("offset") ?? 0);
        const limit = Number(search.get("limit") ?? PREVIEW_PAGES);
        const whole = previewOf(
          `evaluation_v${report.version}_report.pdf`,
          `${report.task_code} evaluation`,
          layoutOf(params.taskId).blocks,
          layoutOf(params.taskId).format,
          comparedWith(report.project.id, layoutOf(params.taskId).blocks),
        );
        return HttpResponse.json({
          ...whole,
          offset,
          pages: whole.pages.slice(offset, offset + limit),
        });
      },
    ),
    http.get("*/api/study-templates/:templateId/preview", ({ params }) => {
      const template = listedStudyTemplates().find((item) => item.id === params.templateId);
      if (!template) return HttpResponse.json({ status: 404, title: "Not found" }, { status: 404 });
      return HttpResponse.json({
        ...previewOf(
          `${safeStem(template.name)}_sample.pdf`,
          template.name,
          template.blocks,
          template.format ?? {},
        ),
        sample: true,
      });
    }),
    http.get("*/api/study-templates/:templateId/preview/pdf", () =>
      HttpResponse.text(emptyPdf, { headers: { "content-type": "application/pdf" } }),
    ),
    http.post("*/api/study-templates/preview/pdf", () =>
      HttpResponse.text(emptyPdf, { headers: { "content-type": "application/pdf" } }),
    ),
    http.post("*/api/study-templates/preview", async ({ request }) => {
      const draft = (await request.json()) as PreviewDraft;
      return HttpResponse.json({
        ...previewOf(
          `${safeStem(draft.name)}_sample.pdf`,
          draft.name,
          draft.blocks,
          draft.format ?? {},
        ),
        sample: true,
      });
    }),
    http.get("*/api/review-tasks/:taskId/evaluation/exports/report.pdf", () =>
      HttpResponse.text(emptyPdf, { headers: { "content-type": "application/pdf" } }),
    ),
    http.get("*/api/review-tasks/:taskId/evaluation/exports/report.docx", () =>
      HttpResponse.text("PK fake evaluation report docx", {
        headers: {
          "content-type": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        },
      }),
    ),
    http.get("*/api/review-tasks/:taskId/evaluation/exports/first-reads.csv", () =>
      HttpResponse.text(
        "evaluation_version,question,unaided_answer,aided_answer,outcome\n1,diagnosis,No tumor,Macrometastasis,changed\n",
        { headers: { "content-type": "text/csv; charset=utf-8" } },
      ),
    ),
    http.get("*/api/review-tasks/:taskId/evaluation/exports/report.html", () =>
      HttpResponse.text("<!DOCTYPE html><html><body>Evaluation report</body></html>", {
        headers: { "content-type": "text/html; charset=utf-8" },
      }),
    ),
  ];
}
