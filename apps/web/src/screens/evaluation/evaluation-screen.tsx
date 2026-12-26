import { plural } from "@lingui/core/macro";
import { Trans, useLingui } from "@lingui/react/macro";
import {
  type EvaluationReport,
  type EvaluationReportFormat,
  reportBlockSchema,
  type TaskReportLayout,
  useGetDisagreementQueue,
  useGetEvaluationReport,
  useGetEvaluationVersion,
  useGetReviewTask,
  useGetTaskEvaluation,
  useGetTaskReportLayout,
  useListEvaluationChanges,
  useListEvaluationVersions,
  useListReviewTasks,
  useListStudyTemplates,
} from "@parfocal/api-client";
import { Banner, InlineError } from "@parfocal/ui/components/banner";
import { Button, buttonVariants } from "@parfocal/ui/components/button";
import { Breadcrumbs } from "@parfocal/ui/components/flow-page";
import { Icon } from "@parfocal/ui/components/icon";
import { PageTitle } from "@parfocal/ui/components/page-header";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@parfocal/ui/components/select";
import { StatusTag } from "@parfocal/ui/components/tag";
import { TextLink } from "@parfocal/ui/components/text-link";
import { FoldingZone } from "@parfocal/ui/components/zone";
import { cn } from "@parfocal/ui/lib/utils";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { destinations } from "../../shell/destinations.ts";
import { useRouterLink } from "../../shell/router-link.tsx";
import { SidebarToggle } from "../../shell/sidebar-toggle.tsx";
import { AdjudicationRows, useTaskAdjudications } from "../disagreements/adjudication-rows.tsx";
import { failedToLoad, LoadFailed } from "../load-failed.tsx";
import { usePeople } from "../people.ts";
import { okData } from "../placeholder.tsx";
import { useScreenToast } from "../project/screen-toast.tsx";
import { TaskPageMenu } from "../project/task-page-menu.tsx";
import { toReviewStyle } from "../review/decision-mapping.ts";
import { cutoffOf, scoreBlockKind } from "./ai-scores.ts";
import { ArrangeEditor } from "./arrange-editor.tsx";
import { CutoffZone } from "./cutoff-zone.tsx";
import { downloadExport } from "./download-export.ts";
import { OlderRulesNote } from "./older-rules-note.tsx";
import { LazyTaskPdf } from "./pdf-overlay-lazy.tsx";
import { type PageBlock, planOf, ReportPage } from "./report-pages.tsx";
import { RescorePanel } from "./rescore-panel.tsx";
import { ShareLinks } from "./share-links.tsx";
import { DataFileList, saveExports } from "./task-outputs.tsx";
import { EarlierVersionBanner, VersionPicker } from "./version-picker.tsx";

export type EvaluationScene = "report" | "draft" | "arrange" | "retiredtpl" | "exportfail";

const fromLayout = (blocks: readonly object[]): PageBlock[] =>
  blocks.map((block, index) => ({
    ...reportBlockSchema.parse({ width: "full", ...block }),
    id: `${String((block as { kind: string }).kind)}-${index}`,
  }));

const shortDay = (iso: string) =>
  new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short" });

export function EvaluationScreen({
  taskId,
  scene,
  onScene,
  previewing = false,
  onPreview = () => undefined,
}: {
  taskId: string;
  scene: EvaluationScene;
  onScene: (scene: EvaluationScene) => void;
  previewing?: boolean;
  onPreview?: (open: boolean) => void;
}) {
  const reportQuery = useGetEvaluationReport(taskId);
  const layoutQuery = useGetTaskReportLayout(taskId);
  const report = okData(reportQuery.data);
  const layout = okData(layoutQuery.data);
  if (failedToLoad(reportQuery) || failedToLoad(layoutQuery)) {
    return (
      <main className="p-8">
        <LoadFailed
          title={<Trans>The evaluation could not load</Trans>}
          queries={[reportQuery, layoutQuery]}
        />
      </main>
    );
  }
  if (!report || !layout) return null;
  return (
    <EvaluationBody
      taskId={taskId}
      report={report}
      layout={layout}
      scene={scene}
      onScene={onScene}
      previewing={previewing}
      onPreview={onPreview}
    />
  );
}

function EvaluationBody({
  taskId,
  report: liveReport,
  layout,
  scene,
  onScene,
  previewing,
  onPreview,
}: {
  taskId: string;
  report: EvaluationReport;
  layout: TaskReportLayout;
  scene: EvaluationScene;
  onScene: (scene: EvaluationScene) => void;
  previewing: boolean;
  onPreview: (open: boolean) => void;
}) {
  const { t } = useLingui();

  const liveEvaluation = okData(useGetTaskEvaluation(taskId).data);
  const signedVersions = (okData(useListEvaluationVersions(taskId).data) ?? []).filter(
    (entry) => entry.signed,
  );
  const latestVersion = signedVersions.find((entry) => entry.latest);
  const [picked, setPicked] = useState<number | null>(null);
  const earlier =
    picked !== null && picked !== latestVersion?.version
      ? signedVersions.find((entry) => entry.version === picked)
      : undefined;
  const storedEvaluation = okData(
    useGetEvaluationVersion(taskId, earlier?.version ?? 0, {
      query: { enabled: earlier !== undefined },
    }).data,
  );
  const evaluation = earlier ? storedEvaluation : liveEvaluation;
  const report = earlier
    ? {
        ...liveReport,
        version: earlier.version,
        signed_at: earlier.signed_at,
        signed_by_user_id: earlier.signed_by_user_id,
      }
    : liveReport;
  const task = okData(useGetReviewTask(taskId).data);
  const countsAsChanges = task?.counts_as_changes;
  const style = toReviewStyle(task?.decision);
  const queue = okData(useGetDisagreementQueue(taskId).data)?.rows ?? [];
  const adjudicated = useTaskAdjudications(taskId);
  const logged = okData(useListEvaluationChanges(taskId).data);
  const changes = (logged?.changes ?? []).filter(
    (change) => change.version === (earlier?.version ?? logged?.signed_version),
  );
  const templates = okData(useListStudyTemplates().data) ?? [];
  const others = (okData(useListReviewTasks(report.project.id).data) ?? []).filter(
    (other) => other.id !== taskId,
  );
  const person = usePeople();
  const nameOf = (userId: string) => person(userId)?.name ?? "";
  const renderLink = useRouterLink();
  const toast = useScreenToast();
  const [blocks, setBlocks] = useState<PageBlock[]>(() => fromLayout(layout.blocks));
  const [arranged, setArranged] = useState(layout.own);
  const [format, setFormat] = useState(
    () => (layout.format ?? report.template.format) as EvaluationReportFormat,
  );
  const [templateName, setTemplateName] = useState(report.template.name);
  const [version, setVersion] = useState(report.template.version);
  const [saving, setSaving] = useState<"report" | "data" | null>(null);
  const [failed, setFailed] = useState(scene === "exportfail");
  const arranging = scene === "arrange";
  const retired = report.template.retired_on !== null && version === report.template.version;
  const projectHref = destinations.project(report.project.id);
  const plan = planOf(blocks, format);
  const pageCount = plan.length;
  const pageProps = {
    report,
    evaluation,
    queue,
    changes,
    blocks,
    format,
    pages: pageCount,
    templateVersion: version,
    nameOf,
    countsAsChanges,
    style,
  };

  const change = (next: PageBlock[]) => {
    setBlocks(next);
    setArranged(true);
  };
  const scoreBlock = blocks.find((block) => block.kind === scoreBlockKind);
  const pickedBlock = blocks.find((block) => block.kind === "comparison" && block.task_id);
  const offered = others.find((other) => other.id === pickedBlock?.task_id) ?? others[0] ?? null;
  const showComparison = () =>
    requestAnimationFrame(() =>
      document
        .querySelector('[data-kind="comparison"]')
        ?.scrollIntoView({ block: "center", behavior: "smooth" }),
    );
  const compare = () => {
    if (!offered) return;
    if (pickedBlock) {
      showComparison();
      toast.show(t`${offered.code}, ${offered.name}, is already next to this one`);
      return;
    }
    const block: PageBlock = {
      id: `comparison-${Date.now()}`,
      kind: "comparison",
      title: t`Comparison`,
      width: "full",
      show_title: true,
      page_break: false,
      task_id: offered.id,
    };
    change([...blocks, block]);
    showComparison();
    toast.show(t`${offered.code}, ${offered.name}, is now next to this one`, () =>
      setBlocks(blocks),
    );
  };
  const offeredDownloads = new Set<string>(
    format.downloads ?? report.formats.map((item) => item.key),
  );
  const downloadReport = async (reportFormat: "pdf" | "docx" | "html" = "pdf") => {
    if (failed || scene === "exportfail") {
      setFailed(true);
      return;
    }
    setSaving("report");
    if (!(await saveExports(taskId, [reportFormat], toast.show, earlier?.version))) {
      setFailed(true);
    }
    setSaving(null);
  };
  const downloadData = async (formats: string[]) => {
    setSaving("data");
    await saveExports(taskId, formats, toast.show);
    setSaving(null);
  };
  const downloadCsv = async () => {
    const saved = await Promise.all([
      downloadExport(taskId, "decisions"),
      downloadExport(taskId, "objects"),
    ]);
    if (saved.some((name) => name === null)) {
      setFailed(true);
      return;
    }
    toast.show(t`2 CSV files saved to Downloads`);
  };
  const switchTemplate = (id: string | null) => {
    const picked = templates.find((item) => item.id === id);
    if (!picked) return;
    const before = { blocks, name: templateName, version };
    setTemplateName(picked.name);
    setVersion(picked.version);
    setBlocks(
      picked.blocks.map((block, index) => ({
        ...reportBlockSchema.parse({ width: "full", ...block }),
        id: `${block.kind}-${index}`,
      })),
    );
    setArranged(false);
    toast.show(t`The report now uses ${picked.name} v${picked.version}`, () => {
      setBlocks(before.blocks);
      setTemplateName(before.name);
      setVersion(before.version);
    });
  };

  const crumbs = [
    { label: report.project.name, href: projectHref },
    { label: t`Review tasks`, href: `${projectHref}?tab=tasks` },
    { label: `${report.task_code} · ${report.round_name}`, href: `${projectHref}?tab=tasks` },
    arranging
      ? { label: t`Evaluation report`, href: `/tasks/${taskId}/evaluation` }
      : { label: t`Evaluation report` },
    ...(arranging ? [{ label: t`Arrange blocks and format` }] : []),
  ];
  const pages = (
    <div className="grid justify-items-center-safe gap-6 py-6">
      {plan.map((layout, index) => (
        <ReportPage
          key={`${layout.appendix ?? "page"}-${layout.rows.flat().join(".")}-${layout.closing}`}
          page={index + 1}
          plan={layout}
          {...pageProps}
        />
      ))}
    </div>
  );

  return (
    <main className="flex min-h-0 flex-1 flex-col gap-(--density-flow-gap) px-7 pt-4 pb-5">
      <header className="grid gap-2">
        <Breadcrumbs start={<SidebarToggle />} renderLink={renderLink} items={crumbs} />
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="grid gap-1">
            <PageTitle>
              {report.round_name} · {report.model}
            </PageTitle>
            <p className="m-0 text-body-sm text-fg-dim">
              {report.project.name} (
              <Trans>
                {report.project.code}) · task {report.task_code}
              </Trans>{" "}
              · <Trans>{pageCount} pages</Trans>
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <StatusTag tone="research">
              <Trans>Research output</Trans>
            </StatusTag>
            {report.signed_at ? (
              <StatusTag tone="accent">
                <Trans>
                  Evaluation v{report.version} · signed {shortDay(report.signed_at)}
                </Trans>
              </StatusTag>
            ) : (
              <StatusTag tone="neutral">
                <Trans>Evaluation v{report.version} · draft</Trans>
              </StatusTag>
            )}
            {changes.length ? (
              <StatusTag tone="warn">
                <Trans>Changed after sign-off · {changes.length} change</Trans>
                {changes.length === 1 ? "" : t`s`}
              </StatusTag>
            ) : null}
            {arranging ? (
              <span className="text-body-sm text-fg-dim">
                <Trans>Arranging · {blocks.length} blocks</Trans>
              </span>
            ) : null}
            {signedVersions.length > 1 ? (
              <VersionPicker
                versions={signedVersions}
                shown={earlier?.version ?? latestVersion?.version ?? report.version}
                onPick={setPicked}
              />
            ) : null}
            <TaskPageMenu taskId={taskId} />
          </div>
        </div>
        {earlier && latestVersion ? (
          <EarlierVersionBanner
            shown={earlier.version}
            latest={latestVersion.version}
            onBack={() => setPicked(null)}
          />
        ) : null}
        {!earlier && report.signed_at && evaluation && latestVersion ? (
          <OlderRulesNote
            taskId={taskId}
            projectId={report.project.id}
            version={latestVersion.version}
            rules={evaluation.rules ?? 1}
            newest={latestVersion.newest_rules ?? 1}
          />
        ) : null}
      </header>
      {arranging ? (
        <div className="min-h-0 flex-1 overflow-hidden rounded-zone">
          <ArrangeEditor
            taskId={taskId}
            report={report}
            notify={(message) => toast.show(message)}
            onSaved={(saved) => {
              setBlocks(
                saved.blocks.map((block, index) => ({
                  ...reportBlockSchema.parse({ width: "full", ...block }),
                  id: `${String(block.kind)}-${index}`,
                })),
              );
              setFormat(saved.format);
              setArranged(true);
              onScene("report");
            }}
            onBack={() => onScene("report")}
          />
        </div>
      ) : (
        <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
          <section
            aria-label={t`Report pages`}
            className="min-h-0 overflow-auto rounded-zone bg-canvas"
          >
            {pages}
          </section>
          <aside className="grid min-w-0 grid-cols-[minmax(0,1fr)] content-start gap-3 overflow-x-clip">
            <FoldingZone title={t`Layout`} summary={`${templateName} v${version}`} defaultOpen>
              <span className="text-body-sm font-semibold">
                <Trans>Template</Trans>
              </span>
              {retired ? (
                <>
                  <span className="flex items-center gap-2 text-body-sm font-medium text-fg">
                    <Trans>
                      {templateName} v{version}{" "}
                    </Trans>
                    <StatusTag>
                      <Trans>Retired</Trans>
                    </StatusTag>
                  </span>
                  <Banner inline tone="info" className="items-start">
                    <span className="grid justify-items-start gap-2">
                      <span>
                        <b>
                          <Trans>
                            {templateName} v{version} was retired on{" "}
                            {shortDay(`${report.template.retired_on}T12:00:00`)}
                          </Trans>
                          .
                        </b>
                        <Trans>
                          {" "}
                          This report keeps it. New tasks use v{report.template.latest_version}
                        </Trans>
                        .
                      </span>
                      <Button
                        size="sm"
                        onClick={() => {
                          setVersion(report.template.latest_version);
                          toast.show(
                            t`The report now uses ${templateName} v${report.template.latest_version}`,
                          );
                        }}
                      >
                        <Trans>Switch to v{report.template.latest_version}</Trans>
                      </Button>
                    </span>
                  </Banner>
                </>
              ) : (
                <Select
                  value={templates.find((item) => item.name === templateName)?.id ?? null}
                  onValueChange={switchTemplate}
                >
                  <SelectTrigger aria-label={t`Template`} className="w-full">
                    <SelectValue>
                      {templateName} v{version}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {templates
                      .filter((item) => item.retired_at === null)
                      .map((item) => (
                        <SelectItem key={item.id} value={item.id}>
                          {item.name} v{item.name === templateName ? version : item.version}
                        </SelectItem>
                      ))}
                  </SelectContent>
                </Select>
              )}
              <span className="text-body-sm text-fg-dim">
                {arranged
                  ? t`Arranged for this task. The template itself has not changed.`
                  : t`Blocks and format come from the template.`}
                <Trans>
                  {" "}
                  {blocks.length} blocks on {pageCount} pages.
                </Trans>
              </span>
              <Button disabled={earlier !== undefined} onClick={() => onScene("arrange")}>
                <Icon name="sliders" />
                <Trans>Arrange blocks and format</Trans>
              </Button>
            </FoldingZone>
            <FoldingZone title={t`Report`} summary={t`The PDF`} defaultOpen>
              <span className="text-body-sm text-fg-dim">
                <Trans>The evaluation report as one PDF file.</Trans>
              </span>
              {earlier ? null : (
                <Button variant="primary" onClick={() => onPreview(true)}>
                  <Icon name="eye" />
                  <Trans>Preview the PDF</Trans>
                </Button>
              )}
              <Button
                disabled={saving === "data"}
                busy={saving === "report"}
                onClick={() => void downloadReport("pdf")}
              >
                <Icon name="download" />
                <Trans>Download the PDF</Trans>
              </Button>
              {offeredDownloads.has("docx") ? (
                <Button
                  disabled={saving === "data"}
                  busy={saving === "report"}
                  onClick={() => void downloadReport("docx")}
                >
                  <Icon name="download" />
                  <Trans>Download Word</Trans>
                </Button>
              ) : null}
              {offeredDownloads.has("html") ? (
                <Button
                  disabled={saving === "data"}
                  busy={saving === "report"}
                  onClick={() => void downloadReport("html")}
                >
                  <Icon name="download" />
                  <Trans>Download web page</Trans>
                </Button>
              ) : null}
              {failed ? (
                <InlineError
                  actions={
                    <>
                      <TextLink
                        onClick={() => {
                          setFailed(false);
                          void saveExports(taskId, ["pdf"], toast.show).then((saved) => {
                            if (!saved) setFailed(true);
                          });
                        }}
                      >
                        <Trans>Try again</Trans>
                      </TextLink>
                      <TextLink onClick={() => void downloadCsv()}>
                        <Trans>Download CSV only</Trans>
                      </TextLink>
                    </>
                  }
                >
                  <Trans>
                    The PDF could not be made. Try again, or download the CSV files now.
                  </Trans>
                </InlineError>
              ) : null}
            </FoldingZone>
            <FoldingZone title={t`Data files`} summary={t`CSV, GeoJSON and JSON`} defaultOpen>
              {earlier ? (
                <span className="text-body-sm text-fg-dim">
                  <Trans>
                    The data files are made from the current decisions. Go back to version{" "}
                    {latestVersion?.version} to download them.
                  </Trans>
                </span>
              ) : (
                <DataFileList
                  busy={saving === "data"}
                  blocked={saving === "report"}
                  onDownload={(formats) => void downloadData(formats)}
                />
              )}
            </FoldingZone>
            <FoldingZone
              title={t`Compare and share`}
              summary={offered ? t`${offered.code} or a read-only link` : t`A read-only link`}
            >
              <Button
                onClick={compare}
                disabled={!offered}
                className="h-auto min-h-8 py-1.5 whitespace-normal"
              >
                <Icon name="slides" />
                <span className="min-w-0 text-left">
                  {offered
                    ? t`Compare with ${offered.code}, ${offered.name}`
                    : t`No other task to compare`}
                </span>
              </Button>
              <ShareLinks
                taskId={taskId}
                taskCode={report.task_code}
                version={earlier ? earlier.version : null}
              />
            </FoldingZone>
            {task && !earlier ? (
              <FoldingZone title={t`Score another model`} summary={t`Against the final layer`}>
                <RescorePanel taskId={taskId} projectId={task.project_id} />
              </FoldingZone>
            ) : null}
            {adjudicated.length ? (
              <FoldingZone
                title={t`Adjudications`}
                summary={plural(adjudicated.length, { one: "# object", other: "# objects" })}
                defaultOpen
              >
                <AdjudicationRows rows={adjudicated} />
              </FoldingZone>
            ) : null}
            <FoldingZone title={t`Measurements per region`} summary={t`Area and cells`} defaultOpen>
              <p className="m-0 text-body-sm text-fg-dim">
                <Trans>
                  The area, the cells and the cells per mm² of every region the AI drew.
                </Trans>
              </p>
              <Link
                to="/tasks/$taskId/regions"
                params={{ taskId }}
                className={cn(buttonVariants({ size: "sm" }), "w-fit no-underline")}
              >
                <Trans>Open the table</Trans>
              </Link>
            </FoldingZone>
            {evaluation?.scores?.overall.length ? (
              <CutoffZone
                taskId={taskId}
                layout={layout}
                shown={scoreBlock !== undefined}
                cutoff={cutoffOf(scoreBlock?.cutoff, evaluation)}
                signed={report.signed_at !== null}
                onCutoff={(cutoff) =>
                  setBlocks((now) =>
                    now.map((block) =>
                      block.kind === scoreBlockKind ? { ...block, cutoff } : block,
                    ),
                  )
                }
                onAdded={(saved) => {
                  setBlocks(fromLayout(saved));
                  setArranged(true);
                  requestAnimationFrame(() =>
                    document
                      .querySelector(`[data-kind="${scoreBlockKind}"]`)
                      ?.scrollIntoView({ block: "start", behavior: "smooth" }),
                  );
                }}
                notify={toast.show}
              />
            ) : null}
          </aside>
        </div>
      )}
      {previewing ? <LazyTaskPdf taskId={taskId} onClose={() => onPreview(false)} /> : null}
      {toast.node}
    </main>
  );
}
