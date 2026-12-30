import { plural } from "@lingui/core/macro";
import { Trans, useLingui } from "@lingui/react/macro";
import {
  ApiError,
  type DatasetOrigin,
  type DatasetSummary,
  type DatasetVersion,
  type FinalLayerStatus,
  getGetTaskDatasetQueryKey,
  getListDatasetVersionsQueryKey,
  getListPatchExportsQueryKey,
  type PatchExportEntry,
  type ProjectClass,
  type SplitChoice,
  type SplitCounts,
  useBuildFinalLayer,
  useFreezeDatasetVersion,
  useGetProject,
  useGetReviewTask,
  useGetReviewTaskStates,
  useGetTaskDataset,
  useListDatasetVersions,
  useListPatchExports,
} from "@parfocal/api-client";
import { Banner, InlineState } from "@parfocal/ui/components/banner";
import { Button } from "@parfocal/ui/components/button";
import { Checkbox } from "@parfocal/ui/components/checkbox";
import { Breadcrumbs } from "@parfocal/ui/components/flow-page";
import { Icon } from "@parfocal/ui/components/icon";
import type { IconName } from "@parfocal/ui/components/icon-set";
import { Input } from "@parfocal/ui/components/input";
import { Loader } from "@parfocal/ui/components/loader";
import { PageLead, PageTitle } from "@parfocal/ui/components/page-header";
import { RadioGroup, RadioRow } from "@parfocal/ui/components/radio-group";
import { CategoryTag, StatusTag } from "@parfocal/ui/components/tag";
import { cn } from "@parfocal/ui/lib/utils";
import { keepPreviousData, useQueryClient } from "@tanstack/react-query";
import { type ReactNode, Suspense, useState } from "react";
import {
  downloadDatasetVersion,
  downloadPatchExportFile,
  refusalText,
} from "../../annotations/task-export.ts";
import { destinations } from "../../shell/destinations.ts";
import { lazyPart } from "../../shell/lazy-part.ts";
import { usePageTitleDetail } from "../../shell/page-title.ts";
import { useGoTo, useRouterLink } from "../../shell/router-link.tsx";
import { failedToLoad, LoadFailed } from "../load-failed.tsx";
import { okData } from "../placeholder.tsx";
import { usePeople } from "../project/people.ts";
import { useScreenToast } from "../project/screen-toast.tsx";
import {
  type CheckedOrigin,
  checkedOrigins,
  className,
  datasetParams,
  drawnOrigins,
  freezeFilters,
  narrowed,
  type PageFilters,
  shortChecksum,
  sizeText,
  startingFilters,
  toggled,
  totalOf,
} from "./dataset-filters.ts";

const PatchExportDialog = lazyPart(async () => ({
  default: (await import("../../viewer/patch-export-dialog.tsx")).PatchExportDialog,
}));

function problemCode(error: unknown): string | null {
  const code = (error as { problem?: { code?: string } } | null)?.problem?.code;
  return typeof code === "string" ? code : null;
}

function whenText(iso: string): string {
  return new Date(iso).toLocaleString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function objectsLine(objects: number, slides: number): string {
  const counted = plural(objects, { one: "# object", other: "# objects" });
  return plural(slides, {
    one: `${counted} on # slide`,
    other: `${counted} on # slides`,
  });
}

function splitLine(split: SplitCounts): string {
  const training = plural(split.training, { one: "# slide", other: "# slides" });
  const way = split.split_by === "folder" ? ", by folder" : ", by slide";
  return `${training} for training, ${split.validation} for validation${way}`;
}

function useOriginNames(): Record<DatasetOrigin, string> {
  const { t } = useLingui();
  return {
    human: t`Added by a person`,
    "ai-confirmed": t`AI, agreed`,
    "ai-edited": t`AI, edited`,
    "ai-unchecked": t`AI, not checked`,
    "drawn-confirmed": t`Drawn, agreed`,
    "drawn-edited": t`Drawn, edited`,
  };
}

type OriginTone = { bar: string; dot: string };

const originTones: Record<DatasetOrigin, OriginTone> = {
  human: { bar: "bg-res", dot: "bg-res" },
  "ai-confirmed": { bar: "bg-ok", dot: "bg-ok" },
  "ai-edited": { bar: "bg-accent", dot: "bg-accent" },
  "ai-unchecked": { bar: "bg-warn", dot: "bg-warn" },
  "drawn-confirmed": {
    bar: "bg-[color-mix(in_srgb,var(--ok)_55%,transparent)]",
    dot: "bg-[color-mix(in_srgb,var(--ok)_55%,transparent)]",
  },
  "drawn-edited": {
    bar: "bg-[color-mix(in_srgb,var(--accent)_55%,transparent)]",
    dot: "bg-[color-mix(in_srgb,var(--accent)_55%,transparent)]",
  },
};

type StepState = "done" | "current" | "waiting";

function StepMark({ number, state }: { number: number; state: StepState }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "grid size-7 shrink-0 place-items-center rounded-full text-body-sm font-semibold tabular-nums",
        state === "done" && "bg-[color-mix(in_srgb,var(--ok)_16%,transparent)] text-ok",
        state === "current" && "border-[1.5px] border-fg-dim text-fg",
        state === "waiting" && "border border-line text-fg-faint",
      )}
    >
      {state === "done" ? <Icon name="check" size="sm" /> : number}
    </span>
  );
}

function Step({
  id,
  number,
  state,
  icon,
  title,
  lead,
  aside,
  children,
}: {
  id?: string;
  number: number;
  state: StepState;
  icon: IconName;
  title: ReactNode;
  lead: ReactNode;
  aside?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <section
      id={id}
      aria-labelledby={`dataset-step-${number}`}
      className="grid grid-cols-[1.75rem_minmax(0,1fr)] gap-x-4 gap-y-3"
    >
      <StepMark number={number} state={state} />
      <header className="flex min-w-0 flex-wrap items-start justify-between gap-x-6 gap-y-2">
        <div className="grid min-w-0 gap-0.5">
          <h2
            id={`dataset-step-${number}`}
            className="m-0 flex items-center gap-2 text-title-sm font-semibold text-fg"
          >
            <Icon name={icon} className="text-fg-dim" />
            {title}
          </h2>
          <p className="m-0 max-w-[68ch] text-body-sm text-fg-dim">{lead}</p>
        </div>
        {aside}
      </header>
      {children ? <div className="col-start-2 grid min-w-0 gap-3">{children}</div> : null}
    </section>
  );
}

function FilterGroup({ title, children }: { title: ReactNode; children: ReactNode }) {
  return (
    <div className="grid min-w-0 content-start gap-2 p-4">
      <h3 className="m-0 text-body-sm font-semibold text-fg">{title}</h3>
      {children}
    </div>
  );
}

function Choice({
  testId,
  label,
  checked,
  disabled = false,
  dot,
  onChange,
}: {
  testId: string;
  label: ReactNode;
  checked: boolean;
  disabled?: boolean;
  dot?: string;
  onChange: () => void;
}) {
  return (
    <label
      className="-mx-1.5 flex min-h-7 cursor-pointer items-center gap-2 rounded-md px-1.5 text-body-sm text-fg hover:bg-chrome-2"
      data-testid={testId}
    >
      <Checkbox checked={checked} disabled={disabled} onCheckedChange={() => onChange()} />
      {dot ? <span aria-hidden="true" className={cn("size-2 shrink-0 rounded-full", dot)} /> : null}
      <span className="min-w-0">{label}</span>
    </label>
  );
}

function CompositionBar({
  rows,
  total,
}: {
  rows: { key: DatasetOrigin; count: number }[];
  total: number;
}) {
  return (
    <div
      aria-hidden="true"
      className="flex h-3 w-full overflow-hidden rounded-full bg-chrome-3"
      data-testid="dataset-composition"
    >
      {total === 0
        ? null
        : rows
            .filter((row) => row.count > 0)
            .map((row) => (
              <span
                key={row.key}
                className={cn("h-full", originTones[row.key].bar)}
                style={{ width: `${(100 * row.count) / total}%` }}
              />
            ))}
    </div>
  );
}

function CountRows({
  rows,
  total,
}: {
  rows: { key: string; label: string; count: number; dot?: string }[];
  total: number;
}) {
  return (
    <dl className="m-0 grid gap-1.5 text-body-sm">
      {rows.map((row) => (
        <div
          key={row.key}
          className="grid grid-cols-[minmax(0,1fr)_minmax(3rem,6rem)_3ch] items-center gap-3"
          data-testid={`dataset-count-${row.key}`}
        >
          <dt className="flex min-w-0 items-center gap-2 text-fg">
            {row.dot ? (
              <span aria-hidden="true" className={cn("size-2 shrink-0 rounded-full", row.dot)} />
            ) : null}
            <span className="truncate">{row.label}</span>
          </dt>
          <span aria-hidden="true" className="h-1.5 overflow-hidden rounded-full bg-chrome-3">
            <span
              className={cn("block h-full rounded-full", row.dot ?? "bg-fg-faint")}
              style={{ width: total === 0 ? 0 : `${(100 * row.count) / total}%` }}
            />
          </span>
          <dd className="m-0 text-right font-medium text-fg tabular-nums">{row.count}</dd>
        </div>
      ))}
    </dl>
  );
}

function FinalLayer({
  status,
  building,
  onBuild,
}: {
  status: FinalLayerStatus | null | undefined;
  building: boolean;
  onBuild: () => void;
}) {
  const counts = status?.counts;
  const when = status ? whenText(status.built_at) : "";
  return (
    <Step
      number={1}
      state={status ? "done" : "current"}
      icon="layers"
      title={<Trans>Final layer</Trans>}
      lead={
        <Trans>
          Signing off turns every reviewer decision into one layer of answers. The adjudicator's
          outcome wins, rejected objects are dropped, and unsure or open ones stay out.
        </Trans>
      }
      aside={
        <Button data-testid="final-layer-build" busy={building} onClick={onBuild}>
          <Icon name="undo" />
          {status ? <Trans>Build again</Trans> : <Trans>Build the final layer</Trans>}
        </Button>
      }
    >
      {status && counts ? (
        <div className="grid gap-2" data-testid="final-layer-status">
          <p className="m-0 text-caption text-fg-dim">
            <Trans>
              Build {status.build}, {when}
            </Trans>
          </p>
          <div className="flex flex-wrap gap-1.5">
            <StatusTag tone="ok">
              <Trans>{counts.confirmed ?? 0} agreed</Trans>
            </StatusTag>
            <StatusTag tone="accent">
              <Trans>{counts.edited ?? 0} edited</Trans>
            </StatusTag>
            <StatusTag tone="research">
              <Trans>{counts.added ?? 0} added</Trans>
            </StatusTag>
            <StatusTag tone="bad">
              <Trans>{counts.rejected ?? 0} rejected</Trans>
            </StatusTag>
            <StatusTag>
              <Trans>
                {counts.unsure ?? 0} unsure and {counts.open ?? 0} open left out
              </Trans>
            </StatusTag>
          </div>
        </div>
      ) : (
        <p className="m-0 text-body-sm text-fg-dim" data-testid="final-layer-status">
          <Trans>No final layer is built yet.</Trans>
        </p>
      )}
    </Step>
  );
}

function Preview({ summary, classes }: { summary: DatasetSummary; classes: ProjectClass[] }) {
  const { t } = useLingui();
  const names = useOriginNames();
  const total = totalOf(summary.objects);
  const originRows = (Object.keys(names) as DatasetOrigin[])
    .filter((origin) => origin !== "ai-unchecked" || summary.filters.include_unchecked)
    .filter((origin) => !drawnOrigins.has(origin) || (summary.objects[origin] ?? 0) > 0)
    .map((origin) => ({
      key: origin,
      label: names[origin],
      count: summary.objects[origin] ?? 0,
      dot: originTones[origin].dot,
    }));
  const classRows = Object.entries(summary.classes).map(([key, count]) => ({
    key: `class-${key}`,
    label: className(key, classes, t`No class`),
    count,
  }));
  const leftOut = [
    ...(summary.final_layer
      ? [
          { key: "unsure", count: summary.unsure_left_out ?? 0, label: t`unsure` },
          { key: "open", count: summary.open_left_out ?? 0, label: t`open` },
        ]
      : []),
    { key: "unchecked", count: summary.unchecked_left_out, label: t`not checked` },
    { key: "filtered", count: summary.filtered_out, label: t`by the filters` },
    ...(summary.zones_left_out
      ? [
          {
            key: "zones",
            count: summary.zones_left_out,
            label: plural(summary.zones_left_out, {
              one: "zone of the AI",
              other: "zones of the AI",
            }),
          },
        ]
      : []),
  ];
  return (
    <div className="grid content-start" data-testid="dataset-preview">
      <div className="grid gap-2 p-4">
        <p className="m-0 text-body-sm text-fg-dim">
          <Trans>Goes into the dataset</Trans>
        </p>
        <p
          className="m-0 text-page-title font-semibold text-fg tabular-nums"
          data-testid="dataset-total"
        >
          {objectsLine(total, summary.slides.length)}
        </p>
        {summary.split ? (
          <p className="m-0 text-body-sm text-fg-dim tabular-nums" data-testid="dataset-split">
            {splitLine(summary.split)}
          </p>
        ) : null}
        <CompositionBar rows={originRows} total={total} />
      </div>
      <div className="grid divide-y divide-line border-t border-line md:grid-cols-3 md:divide-x md:divide-y-0">
        <div className="grid min-w-0 content-start gap-2 p-4">
          <h3 className="m-0 text-body-sm font-semibold text-fg">
            <Trans>Where each object came from</Trans>
          </h3>
          <CountRows rows={originRows} total={total} />
        </div>
        <div className="grid min-w-0 content-start gap-2 p-4">
          <h3 className="m-0 text-body-sm font-semibold text-fg">
            <Trans>By class</Trans>
          </h3>
          {classRows.length === 0 ? (
            <p className="m-0 text-body-sm text-fg-dim">
              <Trans>No object matches these filters.</Trans>
            </p>
          ) : (
            <CountRows rows={classRows} total={total} />
          )}
        </div>
        <div className="grid min-w-0 content-start gap-2 p-4" data-testid="dataset-left-out">
          <h3 className="m-0 flex items-center gap-1.5 text-body-sm font-semibold text-fg">
            <Icon name="minus-circle" size="sm" className="text-fg-faint" />
            <Trans>Left out</Trans>
          </h3>
          <ul className="m-0 grid list-none gap-1.5 p-0 text-body-sm text-fg-dim">
            {leftOut.map((row) => (
              <li key={row.key} className="flex items-baseline gap-1.5">
                <b className="font-medium text-fg tabular-nums">{row.count}</b>{" "}
                <span>{row.label}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}

function Filters({
  filters,
  setFilters,
  classes,
  base,
  counting,
}: {
  counting: boolean;
  filters: PageFilters;
  setFilters: (next: PageFilters) => void;
  classes: ProjectClass[];
  base: DatasetSummary;
}) {
  const names = useOriginNames();
  const classIds = classes.map((item) => item.id);
  const slideIds = base.slides.map((slide) => slide.slide_id);
  const shown = checkedOrigins.filter(
    (origin) => !drawnOrigins.has(origin) || (base.objects[origin] ?? 0) > 0,
  );
  const picked = shown.filter((origin) => filters.origins.includes(origin));
  return (
    <div
      className="grid divide-y divide-line md:grid-cols-3 md:divide-x md:divide-y-0"
      data-testid="dataset-filters"
    >
      <FilterGroup title={<Trans>Origin</Trans>}>
        <div className="grid gap-0.5">
          {shown.map((origin: CheckedOrigin) => (
            <Choice
              key={origin}
              testId={`filter-origin-${origin}`}
              label={names[origin]}
              dot={originTones[origin].dot}
              checked={filters.origins.includes(origin)}
              disabled={picked.length === 1 && filters.origins.includes(origin)}
              onChange={() => setFilters({ ...filters, origins: toggled(filters.origins, origin) })}
            />
          ))}
          <Choice
            testId="filter-include-unchecked"
            label={<Trans>Include AI objects nobody checked</Trans>}
            dot={originTones["ai-unchecked"].dot}
            checked={filters.includeUnchecked}
            onChange={() => setFilters({ ...filters, includeUnchecked: !filters.includeUnchecked })}
          />
        </div>
      </FilterGroup>
      {classes.length === 0 ? null : (
        <FilterGroup title={<Trans>Class</Trans>}>
          <div className="grid gap-0.5">
            {classes.map((item) => (
              <Choice
                key={item.id}
                testId={`filter-class-${item.key}`}
                label={item.name}
                checked={filters.classIds === null || filters.classIds.includes(item.id)}
                onChange={() =>
                  setFilters({
                    ...filters,
                    classIds: narrowed(filters.classIds, classIds, item.id),
                  })
                }
              />
            ))}
          </div>
          <small className="text-caption text-fg-faint">
            <Trans>Objects with no class go in only while every class is chosen.</Trans>
          </small>
        </FilterGroup>
      )}
      <FilterGroup
        title={counting ? <Trans>Submitted slides</Trans> : <Trans>Signed off slides</Trans>}
      >
        <div className="grid gap-0.5">
          {base.slides.map((slide) => (
            <Choice
              key={slide.slide_id}
              testId={`filter-slide-${slide.label}`}
              label={slide.label}
              checked={filters.slideIds === null || filters.slideIds.includes(slide.slide_id)}
              onChange={() =>
                setFilters({
                  ...filters,
                  slideIds: narrowed(filters.slideIds, slideIds, slide.slide_id),
                })
              }
            />
          ))}
        </div>
      </FilterGroup>
    </div>
  );
}

function VersionRow({
  version,
  review,
  downloading,
  onDownload,
  onPatches,
}: {
  version: DatasetVersion;
  review: boolean;
  downloading: boolean;
  onDownload: () => void;
  onPatches?: (() => void) | undefined;
}) {
  const { t } = useLingui();
  const when = whenText(version.created_at);
  const total = totalOf(version.counts.objects);
  return (
    <li
      className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-x-4 gap-y-1 border-line border-t px-4 py-3 first:border-t-0"
      data-testid={`dataset-version-${version.number}`}
    >
      <CategoryTag icon="lock" className="mt-0.5 tabular-nums">
        <Trans>Version {version.number}</Trans>
      </CategoryTag>
      <div className="grid min-w-0 gap-0.5">
        <p className="m-0 text-body-sm font-medium text-fg">
          {version.note ? version.note : objectsLine(total, version.counts.slides.length)}
        </p>
        <p className="m-0 text-caption text-fg-dim">
          {version.created_by === null
            ? t`${objectsLine(total, version.counts.slides.length)}, frozen by a service on ${when}`
            : t`${objectsLine(total, version.counts.slides.length)}, frozen by ${version.created_by} on ${when}`}
        </p>
        {version.counts.split ? (
          <p
            className="m-0 text-caption text-fg-dim tabular-nums"
            data-testid={`dataset-version-${version.number}-split`}
          >
            {splitLine(version.counts.split)}
          </p>
        ) : null}
        {version.counts.split && version.counts.split.split_by !== "folder" ? (
          <p
            className="m-0 text-caption text-fg-dim"
            data-testid={`dataset-version-${version.number}-by-slide`}
          >
            {review ? (
              <Trans>
                Slides of one folder can be on both sides, and a merged region can be in it twice.
                Freeze a new version before you train a model.
              </Trans>
            ) : (
              <Trans>
                Slides of one folder can be on both sides. Freeze a new version before you train a
                model.
              </Trans>
            )}
          </p>
        ) : null}
        <p className="m-0 text-caption text-fg-faint">
          <Trans>
            SHA-256 {shortChecksum(version.sha256)}, {sizeText(version.bytes)}
          </Trans>
        </p>
      </div>
      <span className="flex flex-wrap justify-end gap-2">
        <Button
          size="sm"
          data-testid={`dataset-version-${version.number}-download`}
          busy={downloading}
          onClick={onDownload}
        >
          <Icon name="download" />
          <Trans>Download</Trans>
        </Button>
        {onPatches === undefined ? null : (
          <Button
            size="sm"
            data-testid={`dataset-version-${version.number}-patches`}
            onClick={onPatches}
          >
            <Icon name="frame" />
            <Trans>Cut patches</Trans>
          </Button>
        )}
      </span>
    </li>
  );
}

function PatchExportRow({
  entry,
  downloading,
  onDownload,
}: {
  entry: PatchExportEntry;
  downloading: boolean;
  onDownload: () => void;
}) {
  const { t } = useLingui();
  const names = {
    cutting: t`Cutting`,
    done: t`Ready`,
    failed: t`Failed`,
  };
  const tones = { cutting: "accent", done: "ok", failed: "bad" } as const;
  const format = entry.format === "coco" ? t`Masks and COCO` : t`Class masks`;
  const version =
    entry.dataset_version === null ? t`the current data` : t`version ${entry.dataset_version}`;
  const who = entry.started_by ?? t`a service`;
  const started = whenText(entry.started_at);
  return (
    <li
      className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 border-line border-t px-4 py-3 first:border-t-0"
      data-testid={`patch-export-${entry.job_id}`}
    >
      <div className="grid min-w-0 gap-0.5">
        <p className="m-0 flex items-center gap-2 text-body-sm font-medium text-fg">
          <Icon name="frame" size="sm" className="text-fg-dim" />
          {format}
          <StatusTag tone={tones[entry.state]} data-testid={`patch-export-${entry.job_id}-state`}>
            {names[entry.state]}
          </StatusTag>
        </p>
        <p className="m-0 text-caption text-fg-dim">
          {entry.finished_at === null
            ? t`Of ${version}, started by ${who} on ${started}`
            : t`Of ${version}, started by ${who} on ${started}, finished on ${whenText(entry.finished_at)}`}
          {entry.bytes === null ? "" : `, ${sizeText(entry.bytes)}`}
        </p>
      </div>
      {entry.state === "done" ? (
        <Button
          size="sm"
          data-testid={`patch-export-${entry.job_id}-download`}
          busy={downloading}
          onClick={onDownload}
        >
          <Icon name="download" />
          <Trans>Download</Trans>
        </Button>
      ) : null}
    </li>
  );
}

function StepStrip({ steps }: { steps: { label: string; state: StepState }[] }) {
  return (
    <ol className="m-0 flex list-none flex-wrap items-center gap-x-2 gap-y-1 p-0 text-body-sm">
      {steps.map((step, index) => (
        <li key={step.label} className="flex items-center gap-2">
          {index > 0 ? <Icon name="next" size="sm" className="text-fg-faint" /> : null}
          <span
            className={cn(
              "inline-flex items-center gap-1.5 whitespace-nowrap",
              step.state === "done" && "text-ok",
              step.state === "current" && "font-semibold text-fg",
              step.state === "waiting" && "text-fg-dim",
            )}
          >
            {step.state === "done" ? <Icon name="check" size="sm" /> : null}
            {step.label}
          </span>
        </li>
      ))}
    </ol>
  );
}

export function DatasetScreen({ taskId }: { taskId: string }) {
  const { t } = useLingui();
  const renderLink = useRouterLink();
  const goTo = useGoTo();
  const queryClient = useQueryClient();
  const toast = useScreenToast();
  const [filters, setFilters] = useState<PageFilters>(startingFilters);
  const [note, setNote] = useState("");
  const [split, setSplit] = useState<SplitChoice>("none");
  const [patchesOf, setPatchesOf] = useState<number | null>(null);
  const [downloading, setDownloading] = useState<string | null>(null);
  const taskQuery = useGetReviewTask(taskId);
  const task = okData(taskQuery.data);
  const projectQuery = useGetProject(task?.project_id ?? "", {
    query: { enabled: Boolean(task) },
  });
  const project = okData(projectQuery.data);
  const people = usePeople();
  const mayFreeze = project?.my_role === "owner";
  const owners = (project?.members ?? [])
    .filter((member) => member.role === "owner")
    .map((member) => people.byId(member.user_id)?.name)
    .filter(Boolean)
    .join(", ");
  const statesQuery = useGetReviewTaskStates(taskId, {
    query: { enabled: task?.kind === "review" },
  });
  const states = okData(statesQuery.data);
  const known = task !== undefined && (task.kind !== "review" || !statesQuery.isPending);
  const notSignedOff = task?.kind === "review" && states !== undefined && !states.signed_off_at;
  const asking = known && !notSignedOff;
  const baseQuery = useGetTaskDataset(
    taskId,
    { include_unchecked: false },
    { query: { enabled: asking } },
  );
  const base = okData(baseQuery.data);
  const summaryQuery = useGetTaskDataset(
    taskId,
    { ...datasetParams(filters), split },
    {
      query: { placeholderData: keepPreviousData, enabled: asking },
    },
  );
  const summary = okData(summaryQuery.data);
  const versionsQuery = useListDatasetVersions(taskId);
  const patchExportsQuery = useListPatchExports(taskId);
  const versions = okData(versionsQuery.data) ?? [];
  const patchExports = okData(patchExportsQuery.data) ?? [];
  const freeze = useFreezeDatasetVersion();
  const rebuild = useBuildFinalLayer();
  const review = task?.kind === "review";
  const counting = task?.kind === "count";
  const classes = (counting ? undefined : task?.classes) ?? base?.class_names ?? [];
  const code = task?.code ?? "";
  usePageTitleDetail(code || null);

  const freezeNow = () => {
    freeze.mutate(
      { taskId, data: { note, filters: freezeFilters(filters), split } },
      {
        onSuccess: (response) => {
          if (response.status !== 201) return;
          setNote("");
          setSplit("none");
          void queryClient.invalidateQueries({ queryKey: getListDatasetVersionsQueryKey(taskId) });
          toast.show(t`Version ${response.data.number} is frozen`);
        },
        onError: (error) => toast.show(refusalText(problemCode(error))),
      },
    );
  };

  const buildNow = () => {
    rebuild.mutate(
      { taskId },
      {
        onSuccess: (response) => {
          if (response.status !== 200) return;
          void queryClient.invalidateQueries({ queryKey: getGetTaskDatasetQueryKey(taskId) });
          toast.show(t`Final layer build ${response.data.build} is ready`);
        },
        onError: (error) => toast.show(refusalText(problemCode(error))),
      },
    );
  };

  const download = async (number: number) => {
    setDownloading(`version-${number}`);
    try {
      const result = await downloadDatasetVersion(taskId, number);
      toast.show(result.state === "saved" ? t`Saved ${result.name}` : refusalText(result.code));
    } finally {
      setDownloading(null);
    }
  };

  const downloadPatches = async (jobId: string) => {
    setDownloading(`patches-${jobId}`);
    try {
      const result = await downloadPatchExportFile(taskId, jobId);
      toast.show(result.state === "saved" ? t`Saved ${result.name}` : refusalText(result.code));
    } finally {
      setDownloading(null);
    }
  };

  const closePatches = () => {
    setPatchesOf(null);
    void queryClient.invalidateQueries({ queryKey: getListPatchExportsQueryKey(taskId) });
  };

  const finalBuilt = Boolean(base?.final_layer);
  const strip: { label: string; state: StepState }[] = [
    ...(review
      ? [{ label: t`Final layer`, state: (finalBuilt ? "done" : "current") as StepState }]
      : []),
    {
      label: t`Choose objects`,
      state: review && !finalBuilt ? "waiting" : versions.length > 0 ? "done" : "current",
    },
    { label: t`Freeze a version`, state: versions.length > 0 ? "done" : "current" },
    {
      label: counting ? t`Download` : t`Download or cut patches`,
      state: versions.length > 0 ? "current" : "waiting",
    },
  ];

  const refusedCode = baseQuery.isError ? problemCode(baseQuery.error) : null;
  const unsignedReview =
    notSignedOff ||
    (review && (refusedCode === "nothing-signed-off" || refusedCode === "task-not-signed-off"));
  const uncounted = counting && refusedCode === "nothing-signed-off";
  const refusal = uncounted
    ? t`No slide is ready yet. A slide goes into the dataset once everyone on it has submitted a count.`
    : unsignedReview
      ? refusalText("task-not-signed-off")
      : baseQuery.isError
        ? refusalText(refusedCode)
        : null;

  const refused =
    baseQuery.error instanceof ApiError &&
    baseQuery.error.status >= 400 &&
    baseQuery.error.status < 500;
  const needed = [
    taskQuery,
    projectQuery,
    statesQuery,
    ...(refused || unsignedReview
      ? []
      : [baseQuery, summaryQuery, versionsQuery, patchExportsQuery]),
  ];
  if (needed.some(failedToLoad)) {
    return (
      <main className="p-8">
        <LoadFailed title={<Trans>The dataset could not load</Trans>} queries={needed} />
      </main>
    );
  }
  if (task === undefined || project === undefined) {
    return <Loader label={t`Opening the task`} size="page" />;
  }
  return (
    <main
      className="mx-auto flex min-h-0 w-full max-w-6xl flex-1 flex-col gap-8 overflow-auto px-7 pt-5 pb-10"
      data-testid="dataset-screen"
    >
      <header className="grid gap-3">
        <Breadcrumbs
          renderLink={renderLink}
          items={[
            { label: t`My work`, href: destinations.myWork() },
            {
              label: project?.name ?? t`Project`,
              ...(task ? { href: destinations.project(task.project_id) } : {}),
            },
            {
              label: `${code} · ${task?.name ?? ""}`,
              ...(task ? { href: `${destinations.project(task.project_id)}?tab=tasks` } : {}),
            },
            { label: t`Dataset` },
          ]}
        />
        <div className="grid gap-1">
          <PageTitle className="flex items-center gap-2.5">
            <Icon name="database" size="md" className="text-fg-dim" />
            <Trans>Dataset of {code}</Trans>
          </PageTitle>
          <PageLead className="max-w-[72ch]">
            {review ? (
              <Trans>
                Turns the checked answers of this task into training data. Choose which objects go
                in, freeze a numbered version, then download it or cut it into image patches.
              </Trans>
            ) : counting ? (
              <Trans>
                Turns the submitted counts of this task into training data. Every cell counted as
                positive or negative goes in with its outline, and undefined cells stay out. When
                people count alone, a cell goes in with the state most of them gave it.
              </Trans>
            ) : (
              <Trans>
                Turns the checked annotations of this task's signed off slides into training data.
                Choose which objects go in, freeze a numbered version, then download it or cut it
                into image patches.
              </Trans>
            )}
          </PageLead>
        </div>
        {refusal === null ? <StepStrip steps={strip} /> : null}
      </header>
      {refusal !== null ? (
        <Banner
          tone="bad"
          icon="info"
          inline
          data-testid="dataset-refusal"
          actions={
            uncounted ? (
              <Button variant="primary" onClick={() => void goTo(`/tasks/${taskId}/results`)}>
                <Trans>See the results</Trans>
              </Button>
            ) : unsignedReview || refusedCode === "nothing-signed-off" ? (
              <Button variant="primary" onClick={() => void goTo(destinations.signOff(taskId))}>
                <Icon name="check" />
                <Trans>Go to sign-off</Trans>
              </Button>
            ) : undefined
          }
        >
          {refusal}
        </Banner>
      ) : null}
      {review && !unsignedReview ? (
        <FinalLayer status={base?.final_layer} building={rebuild.isPending} onBuild={buildNow} />
      ) : null}
      {refusal !== null ? null : base === undefined || summary === undefined ? (
        <Loader label={t`Counting the dataset`} size="page" />
      ) : (
        <>
          <Step
            number={review ? 2 : 1}
            state={versions.length > 0 ? "done" : "current"}
            icon="sliders"
            title={<Trans>Choose what goes in</Trans>}
            lead={
              <Trans>
                By default only objects a person checked go in. Narrow by origin, class or slide and
                the counts update as you go.
              </Trans>
            }
          >
            <div className="overflow-hidden rounded-lg border border-line bg-surf-panel">
              <Filters
                filters={filters}
                setFilters={setFilters}
                classes={classes}
                base={base}
                counting={counting}
              />
              <div className="border-t border-line bg-surf-panel">
                <Preview summary={summary} classes={classes} />
              </div>
            </div>
          </Step>
          <Step
            number={review ? 3 : 2}
            state={versions.length > 0 ? "done" : "current"}
            icon="lock"
            title={<Trans>Freeze a version</Trans>}
            lead={
              <Trans>
                Saves exactly these objects once, with a number and a checksum, so you can say which
                data trained a model. Nobody can change a frozen version.
              </Trans>
            }
          >
            {mayFreeze ? (
              <div className="grid gap-4 rounded-lg border border-line bg-surf-panel p-4">
                <RadioGroup
                  aria-label={t`Split into training and validation`}
                  value={split}
                  onValueChange={(value) => setSplit(value === "folder" ? "folder" : "none")}
                  className="grid gap-3"
                >
                  <RadioRow
                    value="none"
                    data-testid="dataset-split-none"
                    title={<Trans>No split</Trans>}
                    text={
                      <Trans>The version names no side, so you split the slides yourself.</Trans>
                    }
                  />
                  <RadioRow
                    value="folder"
                    data-testid="dataset-split-folder"
                    title={<Trans>Suggested split by folder</Trans>}
                    text={
                      <Trans>
                        About 20% of the folders go to validation. Slides of one folder or with the
                        same file stay on one side.
                      </Trans>
                    }
                  />
                </RadioGroup>
                <div className="flex flex-wrap items-center gap-3">
                  <Input
                    id="dataset-note"
                    data-testid="dataset-note"
                    aria-label={t`Note for this version`}
                    maxLength={500}
                    value={note}
                    placeholder={t`Note, such as the model it trains (optional)`}
                    onChange={(event) => setNote(event.target.value)}
                    className="min-w-60 flex-1"
                  />
                  <Button
                    variant="primary"
                    data-testid="dataset-freeze"
                    disabled={totalOf(summary.objects) === 0}
                    busy={freeze.isPending}
                    onClick={freezeNow}
                    className="shrink-0"
                  >
                    <Icon name="lock" />
                    <Trans>
                      Freeze {objectsLine(totalOf(summary.objects), summary.slides.length)}
                    </Trans>
                  </Button>
                </div>
              </div>
            ) : (
              <InlineState
                title={t`Only an owner freezes a version`}
                data-testid="dataset-owners-only"
              >
                {owners ? (
                  <Trans>
                    Ask an owner of this project: {owners}. You can still download every frozen
                    version.
                  </Trans>
                ) : (
                  <Trans>
                    Ask an owner of this project. You can still download every frozen version.
                  </Trans>
                )}
              </InlineState>
            )}
          </Step>
          <Step
            id="dataset-versions"
            number={review ? 4 : 3}
            state={versions.length > 0 ? "current" : "waiting"}
            icon="download"
            title={<Trans>Use a version</Trans>}
            lead={
              counting ? (
                <Trans>Download a version as GeoJSON with its manifest.</Trans>
              ) : (
                <Trans>
                  Download a version as GeoJSON with its manifest, or cut it into image patches with
                  masks for training. Cutting runs in the background and its files are listed here.
                </Trans>
              )
            }
          >
            <div className="grid gap-2">
              <h3 className="m-0 text-body-sm font-semibold text-fg">
                <Trans>Frozen versions</Trans>
              </h3>
              {versions.length === 0 ? (
                <InlineState title={t`No version is frozen yet`} data-testid="dataset-no-versions">
                  {mayFreeze && counting ? (
                    <Trans>Freeze one above to download it.</Trans>
                  ) : mayFreeze ? (
                    <Trans>Freeze one above to download it or cut patches.</Trans>
                  ) : (
                    <Trans>A version an owner freezes is listed here to download.</Trans>
                  )}
                </InlineState>
              ) : (
                <ul
                  className="m-0 list-none rounded-lg border border-line bg-surf-panel p-0"
                  data-testid="dataset-versions"
                >
                  {versions.map((version) => (
                    <VersionRow
                      key={version.id}
                      version={version}
                      review={review}
                      downloading={downloading === `version-${version.number}`}
                      onDownload={() => void download(version.number)}
                      onPatches={counting ? undefined : () => setPatchesOf(version.number)}
                    />
                  ))}
                </ul>
              )}
            </div>
            {counting ? null : (
              <div className="grid gap-2">
                <h3 className="m-0 text-body-sm font-semibold text-fg">
                  <Trans>Patch exports</Trans>
                </h3>
                {patchExports.length === 0 ? (
                  <p
                    className="m-0 rounded-lg border border-dashed border-line p-4 text-body-sm text-fg-dim"
                    data-testid="dataset-no-patch-exports"
                  >
                    <Trans>No patches are cut yet.</Trans>
                  </p>
                ) : (
                  <ul
                    className="m-0 list-none rounded-lg border border-line bg-surf-panel p-0"
                    data-testid="dataset-patch-exports"
                  >
                    {patchExports.map((entry) => (
                      <PatchExportRow
                        key={entry.job_id}
                        entry={entry}
                        downloading={downloading === `patches-${entry.job_id}`}
                        onDownload={() => void downloadPatches(entry.job_id)}
                      />
                    ))}
                  </ul>
                )}
              </div>
            )}
          </Step>
        </>
      )}
      {patchesOf === null ? null : (
        <Suspense fallback={null}>
          <PatchExportDialog taskId={taskId} datasetVersion={patchesOf} onClose={closePatches} />
        </Suspense>
      )}
      {toast.node}
    </main>
  );
}
