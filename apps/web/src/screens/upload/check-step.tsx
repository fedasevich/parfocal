import { t } from "@lingui/core/macro";
import { Trans, useLingui } from "@lingui/react/macro";
import type { UploadBatch, UploadProblem } from "@parfocal/api-client";
import { Banner } from "@parfocal/ui/components/banner";
import { Button } from "@parfocal/ui/components/button";
import { Icon, type IconName } from "@parfocal/ui/components/icon";
import { FactList } from "@parfocal/ui/components/inspector";
import { SegmentedControl } from "@parfocal/ui/components/segmented-control";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@parfocal/ui/components/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@parfocal/ui/components/table";
import { StatusTag } from "@parfocal/ui/components/tag";
import { TextLink } from "@parfocal/ui/components/text-link";
import { Hint, Zone } from "@parfocal/ui/components/zone";
import { lazyText } from "@parfocal/ui/lib/lazy-text";
import { cn } from "@parfocal/ui/lib/utils";
import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { SlidePicker } from "./files-step.tsx";
import { SlideOverlay } from "./parts.tsx";
import { gb, plural, type UploadModel, type UploadScene, type UploadState } from "./state.ts";

const problemLook: Record<
  UploadProblem["kind"],
  { icon: IconName; tag: string; tone: "bad" | "warn" }
> = lazyText(() => ({
  "read-error": { icon: "x-circle", tag: t`Read error`, tone: "bad" },
  scale: { icon: "expand", tag: t`Does not line up`, tone: "warn" },
  "new-classes": { icon: "flag", tag: t`New classes`, tone: "warn" },
}));

const classColours: Record<string, string> = {
  Tumor: "var(--c-tumor)",
  Stroma: "var(--c-stroma)",
  Immune: "var(--c-immune)",
  Other: "var(--c-other)",
};

export function ProblemZone({
  icon,
  tag,
  tone,
  title,
  file,
  text,
  evidence,
  extra,
  actions,
}: {
  icon: IconName;
  tag: string;
  tone: "bad" | "warn";
  title: string;
  file: string;
  text: string;
  evidence?: ReactNode;
  extra?: ReactNode;
  actions: ReactNode;
}) {
  return (
    <Zone className="gap-3.5" data-testid="upload-problem">
      <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-2.5">
        <Icon name={icon} className={cn("mt-1", tone === "bad" ? "text-bad" : "text-warn")} />
        <div className="grid min-w-0 gap-0.5">
          <h3 className="m-0 text-title-sm leading-[1.3] font-semibold text-fg">{title}</h3>
          <span className="block font-mono text-body-sm text-fg-dim">{file}</span>
        </div>
        <StatusTag tone={tone}>{tag}</StatusTag>
      </div>
      <Hint>{text}</Hint>
      {evidence ? <div className="border-y border-line">{evidence}</div> : null}
      {extra}
      <div className="flex flex-wrap items-center gap-2">{actions}</div>
    </Zone>
  );
}

export function DoneRow({
  file,
  what,
  out,
  onUndo,
}: {
  file: string;
  what: string;
  out?: boolean;
  onUndo: () => void;
}) {
  return (
    <Zone
      className="grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3"
      data-testid="upload-fixed"
    >
      <Icon name={out ? "minus-circle" : "check"} className={out ? "text-fg-dim" : "text-ok"} />
      <span className="grid min-w-0 gap-0.5">
        <b className="truncate font-mono text-body-sm font-medium text-fg">{file}</b>
        <small className="text-body-sm text-fg-dim">{what}</small>
      </span>
      <Button size="sm" variant="ghost" onClick={onUndo}>
        <Trans>Undo</Trans>
      </Button>
    </Zone>
  );
}

export function CheckStep({
  batch,
  model,
  state,
  set,
  scene,
  projectId,
  projectCode,
  toast,
}: {
  batch: UploadBatch;
  model: UploadModel;
  state: UploadState;
  set: (change: Partial<UploadState>) => void;
  scene: UploadScene;
  projectId: string;
  projectCode: string;
  toast: (message: ReactNode) => void;
}) {
  const { t } = useLingui();

  const open = model.openIn(scene);
  const full = scene === "storagefull" && !state.trimmed;
  const unmatchedScene = scene === "unmatched";
  const left = unmatchedScene ? (state.unmatchedOut ? 1 : 0) : model.leftCount;
  const others = model.files - open;
  const lead =
    scene === "storagefull"
      ? t`Every file reads cleanly. Only the space is short, and nothing uploads until it fits.`
      : open
        ? t`${open} file${open > 1 ? "s need" : " needs"} a look. The other ${plural(others, "file")} ${others === 1 ? "is" : "are"} fine. A file with a problem waits until it is fixed, the rest upload.`
        : left
          ? t`${left} file${left > 1 ? "s are" : " is"} left out. The other ${plural(model.files - left, "file")} read cleanly and upload.`
          : t`Every file reads cleanly and lines up with its slide. Nothing needs you.`;
  const inProject = model.slides.length - model.inFolder.length;
  const rows = [
    {
      icon: "slides" as const,
      label: t`Slides`,
      value:
        scene === "storagefull" && state.trimmed
          ? t`${batch.storage.trimmed_slides} · ${gb(batch.storage.trimmed_gb)}, ${model.slides.length - batch.storage.trimmed_slides} left out`
          : `${model.slides.length} · ${gb(model.sizeGb)}`,
    },
    {
      icon: "layers" as const,
      label: "AI results",
      value: left
        ? t`${plural(model.resultCount - left, "file")}, ${left} left out`
        : plural(model.resultCount, "file"),
    },
    { icon: "link" as const, label: t`Matched`, value: `${model.matched} of ${model.resultCount}` },
    {
      icon: "folder" as const,
      label: t`Folders`,
      value:
        state.folders === "names" && model.inFolder.length > 0
          ? t`1 folder, ${inProject} in the project`
          : t`${plural(model.slides.length, "slide")} in the project`,
    },
    ...(scene === "storagefull"
      ? [
          {
            icon: "database" as const,
            label: t`Space`,
            value: full
              ? t`${batch.storage.needed_gb} GB needed, ${batch.storage.left_gb} GB left in ${projectCode}`
              : t`${batch.storage.trimmed_gb} GB needed, ${batch.storage.left_gb} GB left in ${projectCode}`,
          },
        ]
      : []),
    {
      icon: "warn" as const,
      label: t`To fix`,
      value: open ? `${open} file${open > 1 ? "s" : ""}` : t`Nothing`,
    },
  ];
  const heatmap = batch.results[2];
  const problems = batch.problems.map((problem, index) => {
    const look = problemLook[problem.kind];
    const result = batch.results[problem.result];
    const file = result?.name ?? "";
    if (index === 1 && model.resultTo(2).slide === null) {
      if (state.unmatchedOut) {
        return (
          <DoneRow
            key={file}
            file={file}
            what={t`Left out of this upload`}
            out
            onUndo={() => set({ unmatchedOut: false })}
          />
        );
      }
      return (
        <ProblemZone
          key={file}
          icon="link"
          tag={t`No slide yet`}
          tone="warn"
          title={t`This heatmap has no slide yet`}
          file={file}
          text={t`It sat in results/ and a PNG has no slide ID inside. Pick its slide and Parfocal checks how it lines up.`}
          actions={
            <>
              <SlidePicker
                batch={batch}
                slides={model.slides}
                size="default"
                onPick={(slide) => set({ placed: { ...state.placed, 2: slide } })}
              />
              <Button variant="ghost" onClick={() => set({ unmatchedOut: true })}>
                <Trans>Leave it out</Trans>
              </Button>
            </>
          }
        />
      );
    }
    if (unmatchedScene) {
      return index === 1 ? (
        <DoneRow
          key={file}
          file={heatmap?.name ?? file}
          what={t`Goes with ${batch.slides[model.resultTo(2).slide ?? 2]?.name ?? ""}, placed at level 2, scaled ×4`}
          onUndo={() => {
            const placed = { ...state.placed };
            delete placed[2];
            set({ placed });
          }}
        />
      ) : null;
    }
    if (state.fixed[index]) {
      return (
        <DoneRow
          key={file}
          file={file}
          what={problem.fixed}
          onUndo={() => set({ fixed: { ...state.fixed, [index]: false } })}
        />
      );
    }
    if (!model.problemIn(index)) return null;
    if (state.left[index]) {
      return (
        <DoneRow
          key={file}
          file={file}
          what={t`Left out of this upload`}
          out
          onUndo={() => set({ left: { ...state.left, [index]: false } })}
        />
      );
    }
    const fix = () => set({ fixed: { ...state.fixed, [index]: true } });
    const evidence =
      problem.kind === "read-error" ? (
        <Table>
          <TableBody>
            {problem.lines.map((line) => (
              <TableRow key={line.line}>
                <TableCell kind="id">
                  <Trans>line {line.line}</Trans>
                </TableCell>
                <TableCell kind="id">
                  <Trans>object {line.object}</Trans>
                </TableCell>
                <TableCell kind="id" className="w-full whitespace-normal text-bad">
                  {line.error}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      ) : problem.kind === "scale" ? (
        <div className="flex gap-4 py-3.5">
          <figure className="m-0 grid justify-items-start gap-2 text-caption text-fg-dim">
            <SlideOverlay kind="off" height={128} />
            <figcaption>
              <Trans>Level 0 · 4% on tissue</Trans>
            </figcaption>
          </figure>
          <figure className="m-0 grid justify-items-start gap-2 text-caption">
            <span className="rounded-md outline-2 outline-offset-1 outline-accent">
              <SlideOverlay kind="heat" height={128} />
            </span>
            <figcaption className="font-medium text-fg">
              <Trans>Level 2, ×4 · 97% on tissue</Trans>
            </figcaption>
          </figure>
        </div>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>
                <Trans>In the file</Trans>
              </TableHead>
              <TableHead className="text-right">
                <Trans>Cells</Trans>
              </TableHead>
              <TableHead className="w-1/2">
                <Trans>Class in {projectCode}</Trans>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {batch.new_classes.map((item) => (
              <TableRow key={item.name}>
                <TableCell kind="id">
                  <b>{item.name}</b>
                </TableCell>
                <TableCell kind="number">{item.cells.toLocaleString("en-US")}</TableCell>
                <TableCell>
                  <Select defaultValue={item.to ?? undefined}>
                    <SelectTrigger
                      size="sm"
                      aria-label={t`Class for ${item.name}`}
                      className="w-full"
                    >
                      <SelectValue placeholder={t`Choose a class`} />
                    </SelectTrigger>
                    <SelectContent>
                      {Object.entries(classColours).map(([name, colour]) => (
                        <SelectItem key={name} value={name}>
                          <span className="inline-flex items-center gap-2">
                            <span
                              className="size-2.5 rounded-[3px]"
                              style={{ background: colour }}
                            />
                            {name}
                          </span>
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      );
    return (
      <ProblemZone
        key={file}
        icon={look.icon}
        tag={look.tag}
        tone={look.tone}
        title={problem.title}
        file={file}
        text={problem.text}
        evidence={evidence}
        extra={
          problem.kind === "new-classes" ? (
            <div className="flex flex-wrap items-center justify-between gap-3 text-body-sm text-fg-dim">
              <span>
                <Trans>{batch.unscored_rows} rows have no score</Trans>
              </span>
              <SegmentedControl
                aria-label={t`Rows with no score`}
                defaultValue="keep"
                options={[
                  { value: "keep", label: t`Keep with no score` },
                  { value: "one", label: t`Count as 1.0` },
                ]}
              />
            </div>
          ) : null
        }
        actions={
          <>
            <Button onClick={fix}>{problem.fix}</Button>
            {problem.kind === "read-error" ? (
              <>
                <Button onClick={() => toast(t`Downloads the error report as a CSV (mock)`)}>
                  <Icon name="download" />
                  <Trans>Error report</Trans>
                </Button>
                <Button
                  variant="ghost"
                  nativeButton={false}
                  render={
                    <Link
                      to="/projects/$projectId/upload"
                      params={{ projectId }}
                      search={{ scene: "check", formats: "help" }}
                    />
                  }
                >
                  <Trans>What files work?</Trans>
                </Button>
              </>
            ) : null}
          </>
        }
      />
    );
  });
  return (
    <>
      {full ? (
        <Banner
          tone="warn"
          inline
          actions={
            <>
              <TextLink render={<Link to="/admin" />}>
                <Trans>Storage and sources</Trans>
              </TextLink>
              <Button size="sm" onClick={() => set({ trimmed: true })}>
                <Trans>Remove the 4 largest slides from this upload</Trans>
              </Button>
            </>
          }
        >
          <Trans>
            <b>Not enough space.</b> This upload needs {batch.storage.needed_gb} GB and{" "}
            {projectCode} has {batch.storage.left_gb} GB left of its {batch.storage.allowance_gb} GB
            allowance.
          </Trans>
        </Banner>
      ) : null}
      <Zone title={t`In this upload`} sub={lead}>
        <FactList rows={rows} />
      </Zone>
      {problems}
    </>
  );
}
