import { plural, t } from "@lingui/core/macro";
import { Trans, useLingui } from "@lingui/react/macro";
import {
  type CountsAsChange,
  type Evaluation,
  type EvaluationChange,
  type EvaluationReport,
  type EvaluationReportBlock,
  type EvaluationReportFormat,
  type LayoutPage,
  type QueueRow,
  reportPages,
  useGetEvaluationReport,
  useGetTaskEvaluation,
} from "@parfocal/api-client";
import {
  ConfusionMatrix,
  CountBars,
  MetricTiles,
  ReportBlock,
  ReportBlocks,
  ReportFacts,
  ReportLetterhead,
  ReportObjectsTable,
  ReportSheet,
} from "@parfocal/ui/components/evaluation-report";
import { lazyText } from "@parfocal/ui/lib/lazy-text";
import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { slideLink } from "../../shell/slide-link.ts";
import { okData } from "../placeholder.tsx";
import { agreeWithTheAi, type ReviewStyle } from "../review/decision-mapping.ts";
import { slideThumbUrl } from "../slide-thumb-url.ts";
import {
  bandRows,
  classRows,
  coverageLine,
  cutoffOf,
  cutoffText,
  isRegion,
  leadLine,
  tooFewLine,
} from "./ai-scores.ts";
import { appendixWord, decisionCell, reviewerCells } from "./appendix.ts";
import {
  comparisonRows,
  comparisonSlidesOf,
  durationText,
  headlineMetrics,
  headlineTiles,
  methodsLines,
  opinionRows,
  personMetrics,
  reasonRows,
  withInterval,
} from "./numbers.ts";
import { ScorePicture } from "./score-picture.tsx";

export type PageBlock = EvaluationReportBlock & { id: string };

function ObjectLink({
  report,
  slideId,
  object,
  figure = false,
  children,
}: {
  report: EvaluationReport;
  slideId: string | undefined;
  object: string | undefined;
  figure?: boolean;
  children: ReactNode;
}) {
  const { t } = useLingui();
  if (!slideId) return children;
  return (
    <Link
      {...slideLink({ projectId: report.project.id, slideId, taskId: report.task_id, object })}
      title={object ? t`Open ${object} in the full viewer` : t`Open the slide in the full viewer`}
      data-testid="report-viewer-link"
      className={
        figure
          ? "block"
          : "-my-1 inline-flex min-h-6 min-w-6 items-center text-inherit underline decoration-dotted underline-offset-2 hover:decoration-solid"
      }
    >
      {children}
    </Link>
  );
}

export const planOf = (blocks: PageBlock[], format: EvaluationReportFormat) =>
  reportPages(blocks, format);

type PagesProps = {
  report: EvaluationReport;
  evaluation: Evaluation | undefined;
  queue: QueueRow[];
  changes: EvaluationChange[];
  blocks: PageBlock[];
  format: EvaluationReportFormat;
  templateVersion: number;
  nameOf: (userId: string) => string;
  countsAsChanges?: CountsAsChange[] | undefined;
  style?: ReviewStyle | undefined;
  selected?: string | null | undefined;
  onSelect?: ((id: string) => void) | undefined;
};

const dayMonth = (iso: string) =>
  new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

const signatureLine = (report: EvaluationReport, nameOf: (userId: string) => string) => {
  if (!report.signed_at) return t`Not signed yet.`;
  const name = report.signed_by_user_id ? nameOf(report.signed_by_user_id) : "";
  const at = `${dayMonth(report.signed_at)} at ${time(report.signed_at)}`;
  return name
    ? t`Signed by ${name} on ${at}. Changes after sign-off are logged with a reason.`
    : t`Signed on ${at}. Changes after sign-off are logged with a reason.`;
};

export const changedLine = (count: number, version: number) =>
  t`Changed after sign-off · ${count} change${count === 1 ? "" : "s"} listed at the end · the checksum is of v${version} as signed`;

const time = (iso: string) =>
  new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });

const metricName: Record<string, string> = lazyText(() => ({
  sensitivity: t`Sensitivity`,
  precision: t`Precision`,
  f1: "F1",
  dice: t`Dice`,
}));

function Empty({ children }: { children: ReactNode }) {
  return (
    <p data-slot="report-empty" className="m-0 rounded-[3px] bg-[#f6f4ef] p-2 text-[#555]">
      {children}
    </p>
  );
}

function PaperTable({ head, rows }: { head: string[]; rows: (string | number)[][] }) {
  return (
    <table className="w-full border-collapse text-[8.5px]">
      <thead>
        <tr className="border-b border-[#222] text-left [&>th]:pb-1">
          {head.map((cell) => (
            <th key={cell} scope="col">
              {cell}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.join("|")} className="border-b border-[#ddd] [&>td]:py-1">
            {row.map((cell, index) => (
              <td key={`${head[index]}`}>{cell}</td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

type SlideTableRow = {
  label: string;
  objects: number;
  disagreements: number;
  reviewMs: number | null;
};

function slideRows(report: EvaluationReport, queue: QueueRow[], sortBy = "disagreements") {
  const fromReport = report.slide_rows ?? [];
  let rows: SlideTableRow[];
  if (fromReport.length > 0) {
    rows = fromReport
      .filter((row) => row.objects > 0 || row.review_ms != null)
      .map((row) => ({
        label: row.label,
        objects: row.objects,
        disagreements: row.disagreements,
        reviewMs: row.review_ms ?? null,
      }));
  } else {
    const counts = new Map<string, { objects: number; disagreements: number }>();
    for (const row of queue) {
      const found = counts.get(row.slide_label) ?? { objects: 0, disagreements: 0 };
      found.objects += 1;
      if (row.answers.some((answer) => answer.raw === "disagree")) found.disagreements += 1;
      counts.set(row.slide_label, found);
    }
    rows = [...counts.entries()].map(([label, found]) => ({
      label,
      objects: found.objects,
      disagreements: found.disagreements,
      reviewMs: null,
    }));
  }
  if (sortBy === "objects") return [...rows].sort((a, b) => b.objects - a.objects);
  if (sortBy === "time") return [...rows].sort((a, b) => (b.reviewMs ?? -1) - (a.reviewMs ?? -1));
  if (fromReport.length > 0) return [...rows].sort((a, b) => b.disagreements - a.disagreements);
  return rows;
}

function BlockBody({
  block,
  report,
  evaluation,
  queue,
  format,
  nameOf,
  countsAsChanges = [],
}: {
  block: PageBlock;
  report: EvaluationReport;
  evaluation: Evaluation | undefined;
  queue: QueueRow[];
  format: EvaluationReportFormat;
  nameOf: (userId: string) => string;
  countsAsChanges?: CountsAsChange[] | undefined;
}) {
  const { t } = useLingui();

  const decimals = format.decimals;
  const drawn = evaluation?.ai_result === false;
  const scored = (metrics: readonly string[]) =>
    drawn
      ? metrics.filter((metric) => (personMetrics as readonly string[]).includes(metric))
      : metrics;
  switch (block.kind) {
    case "headline-numbers": {
      const metrics = scored(block.metrics ?? headlineMetrics);
      if (drawn && !metrics.length)
        return (
          <Empty>
            <Trans>This task reviews drawn outlines, so no AI result is scored.</Trans>
          </Empty>
        );
      return (
        <MetricTiles
          tiles={
            evaluation
              ? headlineTiles(evaluation, metrics, decimals, block.confidence_intervals ?? true)
              : []
          }
        />
      );
    }
    case "region-metrics": {
      if (drawn)
        return (
          <Empty>
            <Trans>This task reviews drawn outlines, so no AI result is scored.</Trans>
          </Empty>
        );
      const columns = block.columns ?? ["sensitivity", "precision", "dice"];
      const regions = (evaluation?.classes ?? []).filter((row) => row.kind === "region");
      if (!regions.length)
        return (
          <Empty>
            <Trans>This task has no regions to measure.</Trans>
          </Empty>
        );
      const value = (row: (typeof regions)[number], column: string) => {
        if (column === "dice") {
          const rate = evaluation?.dice[row.class_name];
          return withInterval(rate?.value, rate?.interval, decimals);
        }
        if (column === "f1") return withInterval(row.f1, row.f1_interval, decimals);
        const found = row[column as "sensitivity" | "precision"];
        return withInterval(found.value, found.interval, decimals);
      };
      return (
        <PaperTable
          head={[t`Class`, ...columns.map((column) => metricName[column] ?? column)]}
          rows={regions
            .slice(0, block.rows ?? regions.length)
            .map((row) => [row.class_name, ...columns.map((column) => value(row, column))])}
        />
      );
    }
    case "confusion-matrix":
      if (drawn)
        return (
          <Empty>
            <Trans>This task reviews drawn outlines, so no AI result is scored.</Trans>
          </Empty>
        );
      if (!report.confusion.classes.length)
        return (
          <Empty>
            <Trans>This task has no cells, so there are no cell types to compare.</Trans>
          </Empty>
        );
      return (
        <ConfusionMatrix
          classes={report.confusion.classes}
          counts={report.confusion.counts}
          caption={t`The diagonal is agreement between the AI and the consensus.`}
        />
      );
    case "reviewer-agreement": {
      const values: [
        string,
        number | null | undefined,
        { low: number; high: number } | null | undefined,
      ][] = [
        [t`Fleiss kappa`, evaluation?.fleiss_kappa, evaluation?.fleiss_kappa_interval],
        [t`Cohen kappa`, evaluation?.mean_kappa, evaluation?.mean_kappa_interval],
        [
          t`Cell agreement between reviewers`,
          evaluation?.cell_agreement_between_reviewers.value,
          evaluation?.cell_agreement_between_reviewers.interval,
        ],
      ];
      if (values.every(([, value]) => value == null))
        return (
          <Empty>
            <Trans>Agreement needs two reviewers who answered the same objects.</Trans>
          </Empty>
        );
      return (
        <PaperTable
          head={[t`Measure`, t`Value`]}
          rows={values.map(([name, value, interval]) => [
            name,
            withInterval(value, interval, decimals),
          ])}
        />
      );
    }
    case "disagreement-reasons": {
      const rows = evaluation ? reasonRows(evaluation) : [];
      if (!rows.length)
        return (
          <Empty>
            <Trans>No reviewer gave a reason for disagreeing.</Trans>
          </Empty>
        );
      return <CountBars rows={rows.slice(0, block.top ?? rows.length)} />;
    }
    case "opinion-answers": {
      const rows = evaluation ? opinionRows(evaluation) : [];
      if (!rows.length)
        return (
          <Empty>
            <Trans>No reviewer answered the opinion form.</Trans>
          </Empty>
        );
      return <CountBars heading={report.opinion_question} rows={rows} />;
    }
    case "worst-objects": {
      if (!report.worst.length)
        return (
          <Empty>
            <Trans>No object has a decision yet.</Trans>
          </Empty>
        );
      const rows = report.worst.slice(0, block.rows ?? report.worst.length);
      return (
        <div className="grid gap-1.5">
          <ReportObjectsTable
            people={report.reviewer_ids.map(
              (id, index) => nameOf(id) || `Reviewer ${String.fromCharCode(65 + index)}`,
            )}
            rows={rows.map((row, index) => ({
              id: String(index),
              object: row.object,
              slide: row.slide_label ?? t`Not recorded`,
              what: row.what,
              answers: report.reviewer_ids.map(
                (id) => row.answers.find((answer) => answer.user_id === id)?.raw ?? null,
              ),
            }))}
            renderObject={(id, object) => (
              <ObjectLink
                report={report}
                slideId={rows[Number(id)]?.slide_id ?? undefined}
                object={object}
              >
                {object}
              </ObjectLink>
            )}
          />
          <span className="text-[7.5px] text-[#666]">
            <Trans>
              {rows.length} of {report.objects} objects. Every object is in the CSV with its full
              ID.
            </Trans>
          </span>
        </div>
      );
    }
    case "slide-table": {
      const rows = slideRows(report, queue, block.sort_by ?? "disagreements");
      if (!rows.length)
        return (
          <Empty>
            <Trans>No slide in this task has objects to review.</Trans>
          </Empty>
        );
      const columns = block.columns ?? ["objects", "disagreements"];
      const names: Record<string, string> = {
        objects: t`Objects`,
        disagreements: t`Disagreements`,
        time: t`Start to submit`,
      };
      return (
        <PaperTable
          head={[t`Slide`, ...columns.map((column) => names[column] ?? column)]}
          rows={rows.map((row) => [
            row.label,
            ...columns.map((column) =>
              column === "time"
                ? (durationText(row.reviewMs) ?? t`Not recorded`)
                : row[column as "objects" | "disagreements"],
            ),
          ])}
        />
      );
    }
    case "slide-figure":
      if (!block.slide_id)
        return (
          <Empty>
            <Trans>Pick a slide for this figure.</Trans>
          </Empty>
        );
      return (
        <figure className="m-0 grid gap-1">
          <ObjectLink
            report={report}
            slideId={block.slide_id}
            object={block.object_id ?? undefined}
            figure
          >
            <img
              src={slideThumbUrl(block.slide_id)}
              alt={block.caption || block.title}
              className="w-full"
            />
          </ObjectLink>
          <figcaption className="text-[7.5px] text-[#666]">
            {block.object_id ? `${block.object_id} · ` : ""}
            {block.caption}
          </figcaption>
        </figure>
      );
    case "text":
      if (block.title === "Methods" && !block.body && evaluation) {
        return (
          <div className="grid gap-1" data-methods="">
            {methodsLines(evaluation, countsAsChanges, nameOf, decimals).map((line) => (
              <p key={line} className="m-0">
                {line}
              </p>
            ))}
          </div>
        );
      }
      if (!block.body)
        return (
          <Empty>
            <Trans>This text block is empty.</Trans>
          </Empty>
        );
      return <p className="m-0 whitespace-pre-line">{block.body}</p>;
    case "comparison":
      if (drawn)
        return (
          <Empty>
            <Trans>This task reviews drawn outlines, so no AI result is scored.</Trans>
          </Empty>
        );
      if (!block.task_id)
        return (
          <Empty>
            <Trans>Pick a review task to compare with.</Trans>
          </Empty>
        );
      return (
        <ComparisonBlock
          taskId={block.task_id}
          report={report}
          evaluation={evaluation}
          decimals={decimals}
        />
      );
    case "first-read-changes": {
      const rows = (report.first_read_changes ?? []).filter(
        (row) => !block.questions || block.questions.includes(row.question_key),
      );
      if (!rows.length)
        return (
          <Empty>
            <Trans>No reviewer has a first read to compare yet.</Trans>
          </Empty>
        );
      return (
        <PaperTable
          head={[
            t`Question`,
            t`Reviewer`,
            t`Unaided answer`,
            t`Stayed`,
            t`Changed`,
            t`Direction`,
            t`Changed share`,
          ]}
          rows={rows.map((row) => [
            row.question,
            nameOf(row.reviewer_id) || t`Reviewer`,
            row.answer,
            row.stayed,
            row.changed,
            row.raised || row.lowered
              ? t`${row.raised} raised, ${row.lowered} lowered`
              : row.moves.map((move) => t`${move.count} to ${move.to}`).join(", ") || t`none`,
            withInterval(row.share.value, row.share.interval, decimals),
          ])}
        />
      );
    }
    case "ai-scores":
      if (drawn)
        return (
          <Empty>
            <Trans>This task reviews drawn outlines, so no AI result is scored.</Trans>
          </Empty>
        );
      return evaluation ? (
        <AiScoresBlock evaluation={evaluation} cutoff={cutoffOf(block.cutoff, evaluation)} />
      ) : null;
    case "ai-changes":
      return (
        <Empty>
          <Trans>Only an annotate task counts how the experts changed the AI.</Trans>
        </Empty>
      );
  }
}

function AiScoresBlock({ evaluation, cutoff }: { evaluation: Evaluation; cutoff: number }) {
  const { t } = useLingui();
  const scores = evaluation.scores;
  if (!scores)
    return (
      <Empty>
        <Trans>
          This version was signed before the app measured the AI's scores. A signed version stays as
          it was signed.
        </Trans>
      </Empty>
    );
  if (!scores.overall.length)
    return (
      <Empty>
        <Trans>
          No reviewer has judged an object with an AI score yet. It takes 20 regions or 20 cells
          with a clear answer to show how far the score can be trusted.
        </Trans>
      </Empty>
    );
  const at = cutoffText(cutoff);
  return (
    <div className="grid gap-3 [--paper-seen:calc(100vw-7rem)]" data-slot="ai-scores">
      {scores.overall.map((group) => {
        if (!group.kept_right.length) return <Empty key={group.kind}>{tooFewLine(group)}</Empty>;
        const covered = coverageLine(scores.coverage.find((row) => row.kind === group.kind));
        const classes = scores.classes.filter((row) => row.kind === group.kind);
        return (
          <div key={group.kind} className="grid gap-2">
            <p className="m-0 max-w-[62ch] max-md:max-w-(--paper-seen) text-[13px] leading-[1.35] font-semibold">
              {leadLine(group, cutoff)}
            </p>
            {covered ? (
              <p className="m-0 text-[7.5px] text-[#666] max-md:max-w-(--paper-seen)">{covered}</p>
            ) : null}
            <ScorePicture group={group} cutoff={cutoff} />
            <div className="max-md:max-w-(--paper-seen)">
              <PaperTable
                head={[
                  t`AI score`,
                  isRegion(group) ? t`Regions judged` : t`Cells judged`,
                  t`Right`,
                  t`Share right`,
                ]}
                rows={bandRows(group)}
              />
            </div>
            {classes.length > 1 ? (
              <div className="max-md:max-w-(--paper-seen)">
                <PaperTable
                  head={[t`Class`, t`Judged`, t`Precision at ${at}`, t`Sensitivity at ${at}`]}
                  rows={classRows(classes, cutoff)}
                />
              </div>
            ) : null}
          </div>
        );
      })}
      {scores.overall.some((group) => group.kept_right.length) ? (
        <p className="m-0 text-[7.5px] text-[#666] max-md:max-w-(--paper-seen)">
          <Trans>
            Right means the reviewers' consensus agrees with the AI. Precision is the share of what
            is kept that is right. Sensitivity is the share of what the reviewers confirmed or added
            that is kept. Objects that both the AI and the reviewers missed are in neither.
          </Trans>
        </p>
      ) : null}
    </div>
  );
}

function ComparisonBlock({
  taskId,
  report,
  evaluation,
  decimals,
}: {
  taskId: string;
  report: EvaluationReport;
  evaluation: Evaluation | undefined;
  decimals: number;
}) {
  const { t } = useLingui();

  const otherReport = okData(useGetEvaluationReport(taskId).data);
  const otherEvaluation = okData(useGetTaskEvaluation(taskId).data);
  if (!evaluation || !otherReport || !otherEvaluation)
    return (
      <Empty>
        <Trans>The review task to compare with is not available.</Trans>
      </Empty>
    );
  const head = (side: EvaluationReport) => `${side.task_code}, ${side.model}`;
  const slidesNote = comparisonSlidesOf(report.slides, otherReport.slides);
  return (
    <div className="grid gap-1.5" data-slot="comparison">
      <PaperTable
        head={[t`Measure`, head(report), head(otherReport), t`Change`]}
        rows={comparisonRows(evaluation, otherEvaluation, decimals).map((row) => [
          row.label,
          row.left,
          row.right,
          row.change,
        ])}
      />
      <span className="text-[7.5px] text-[#666]">
        {slidesNote.kind === "same-size" ? (
          <Trans>
            Change is {otherReport.task_code} minus {report.task_code}. Both tasks have{" "}
            {slidesNote.slides} slides.
          </Trans>
        ) : (
          <Trans>
            Change is {otherReport.task_code} minus {report.task_code}. {report.task_code} has{" "}
            {slidesNote.left} slides and {otherReport.task_code} has {slidesNote.right}, so the
            slide sets differ.
          </Trans>
        )}
      </span>
    </div>
  );
}

function Closing({ report, queue, changes, format, nameOf }: PagesProps) {
  const { t } = useLingui();

  const leftOpen = queue.filter((row) => row.state === "left-open");
  return (
    <>
      <ReportBlock title={t`Changes after sign-off`}>
        {changes.length ? (
          <table className="w-full border-collapse text-[8.5px]">
            <tbody>
              {changes.map((change) => (
                <tr
                  key={`${change.version}-${change.object}-${change.at}`}
                  className="border-b border-[#ddd]"
                >
                  <td className="py-1 font-mono font-semibold">
                    <Trans>
                      {change.object} on {change.slide_label}
                    </Trans>
                  </td>
                  <td>
                    {change.text} · "{change.reason}"
                  </td>
                  <td>{change.by_user_id ? nameOf(change.by_user_id) : ""}</td>
                  <td className="text-right">
                    {dayMonth(change.at)}, {time(change.at)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <span className="text-[#555]">
            <Trans>Nothing changed after sign-off.</Trans>
          </span>
        )}
      </ReportBlock>
      <ReportBlock title={t`Left open on purpose`}>
        <span data-phi="">
          {leftOpen.length
            ? leftOpen.map((row) => t`${row.object} on ${row.slide_label}`).join(", ")
            : queue.length === 0 && !report.signed_at
              ? t`No disagreements are listed yet.`
              : t`Every queued object was decided.`}
        </span>
      </ReportBlock>
      {format.signature ? (
        <ReportBlock title={t`Signature`}>
          <span>{signatureLine(report, nameOf)}</span>
        </ReportBlock>
      ) : null}
    </>
  );
}

function Appendix({
  name,
  report,
  queue,
  evaluation,
  format,
  nameOf,
  countsAsChanges = [],
  style = agreeWithTheAi,
}: PagesProps & { name: NonNullable<LayoutPage["appendix"]> }) {
  const { t } = useLingui();

  if (name === "methods") {
    return (
      <ReportBlock title={t`Appendix: methods`}>
        {evaluation ? (
          <div className="grid gap-1">
            {methodsLines(evaluation, countsAsChanges, nameOf, format.decimals).map((line) => (
              <p key={line} className="m-0">
                {line}
              </p>
            ))}
          </div>
        ) : null}
      </ReportBlock>
    );
  }
  if (name === "decisions") {
    return (
      <ReportBlock title={t`Appendix: decisions`}>
        <PaperTable
          head={["ID", t`Slide`, t`Reviewer`, t`Decision`]}
          rows={queue.flatMap((row) =>
            row.answers.map((answer) => [
              row.object,
              row.slide_label,
              nameOf(answer.user_id),
              appendixWord(style, answer.raw, row),
            ]),
          )}
        />
      </ReportBlock>
    );
  }
  return (
    <ReportBlock title={t`Appendix: objects`}>
      <table className="w-full border-collapse text-[8.5px]">
        <thead>
          <tr className="border-b border-[#222] text-left [&>th]:pb-1">
            <th scope="col">
              <Trans>ID</Trans>
            </th>
            <th scope="col">
              <Trans>Slide</Trans>
            </th>
            {report.reviewer_ids.map((id) => (
              <th key={id} scope="col">
                {nameOf(id)}
              </th>
            ))}
            <th scope="col">
              <Trans>Decision</Trans>
            </th>
          </tr>
        </thead>
        <tbody>
          {queue.map((row) => (
            <tr key={row.key} className="border-b border-[#ddd] [&>td]:py-1">
              <td className="font-mono font-semibold">
                <ObjectLink report={report} slideId={row.slide_id} object={row.object}>
                  {row.object}
                </ObjectLink>
              </td>
              <td>{row.slide_label}</td>
              {reviewerCells(row, report.reviewer_ids, style).map((word, index) => (
                <td key={report.reviewer_ids[index]}>{word}</td>
              ))}
              <td>
                {decisionCell(row, style) ?? (row.state === "left-open" ? t`Left open` : t`Open`)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </ReportBlock>
  );
}

export function ReportPage({
  page,
  plan,
  pages,
  ...props
}: PagesProps & { page: number; plan: LayoutPage; pages: number }) {
  const { t } = useLingui();

  const { report, changes, blocks, format, templateVersion, nameOf, selected, onSelect } = props;
  const status = report.signed_at ? t` · signed ${dayMonth(report.signed_at)}` : " · draft";
  const footer = t`${report.task_code} · Evaluation v${report.version}${status}`;
  return (
    <ReportSheet
      page={page}
      pages={pages}
      footer={footer}
      numbering={format.page_numbers}
      landscape={format.orientation === "landscape"}
      header={
        format.running_header && page > 1
          ? t`${report.task_code} · Evaluation report v${report.version}`
          : undefined
      }
      watermark={format.draft_watermark && !report.signed_at ? "DRAFT" : undefined}
      data-paper={format.paper}
      data-text-size={format.text_size}
    >
      {page === 1 ? (
        <>
          <ReportLetterhead
            lab={report.lab}
            kind={t`Parfocal · research output`}
            title={t`Evaluation report`}
            lines={[
              `${report.task_code} · ${report.model}`,
              t`Evaluation v${report.version}${status}`,
              ...(changes[0] ? [changedLine(changes.length, changes[0].version)] : []),
            ]}
          />
          <ReportFacts
            facts={[
              { label: t`Project`, value: `${report.project.name} (${report.project.code})` },
              { label: t`Task`, value: `${report.task_code} · ${report.round_name}` },
              { label: t`Model`, value: report.model },
              {
                label: t`Slides`,
                value: t`${plural(report.slides, { one: "# slide", other: "# slides" })} · ${plural(report.objects, { one: "# object", other: "# objects" })}`,
              },
              {
                label: t`Reviewers`,
                value:
                  report.blinded === false
                    ? t`${plural(report.reviewer_ids.length, { one: "# reviewer", other: "# reviewers" })}, ${plural(report.adjudicators, { one: "# adjudicator", other: "# adjudicators" })}`
                    : t`${plural(report.reviewer_ids.length, { one: "# blind reviewer", other: "# blind reviewers" })}, ${plural(report.adjudicators, { one: "# adjudicator", other: "# adjudicators" })}`,
              },
              { label: t`Template`, value: `${report.template.name} v${templateVersion}` },
            ]}
          />
        </>
      ) : null}
      <ReportBlocks>
        {plan.rows.flat().map((index) => {
          const block = blocks[index];
          if (!block) return null;
          return (
            <ReportBlock
              key={block.id}
              title={block.show_title ? block.title : null}
              half={block.width === "half"}
              selected={selected === block.id}
              data-kind={block.kind}
              data-title={block.title}
              {...(onSelect ? { onSelect: () => onSelect(block.id) } : {})}
            >
              <BlockBody
                block={block}
                report={report}
                evaluation={props.evaluation}
                queue={props.queue}
                format={format}
                nameOf={nameOf}
                countsAsChanges={props.countsAsChanges}
              />
            </ReportBlock>
          );
        })}
        {plan.closing ? <Closing {...props} /> : null}
        {plan.appendix ? <Appendix {...props} name={plan.appendix} /> : null}
      </ReportBlocks>
    </ReportSheet>
  );
}
