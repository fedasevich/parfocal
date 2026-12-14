import { Trans, useLingui } from "@lingui/react/macro";
import { type AiLaunch, cancelModelRun, resumeModelRun } from "@parfocal/api-client";
import { Button } from "@parfocal/ui/components/button";
import { DrawerPanel } from "@parfocal/ui/components/drawer-panel";
import { Icon } from "@parfocal/ui/components/icon";
import { Link } from "@tanstack/react-router";
import { type ReactNode, useState } from "react";
import { formatClock, formatDayMonth } from "../format.ts";
import { SlideThumb } from "../slide-thumb.tsx";
import { useAiRunActions } from "./ai-run-actions.ts";
import {
  activityOf,
  canRunAgain,
  costText,
  formatCompute,
  formatCount,
  foundText,
  retryable,
  slideName,
  slideStatusLook,
  sourceText,
} from "./ai-runs-model.ts";

function Part({ label, side, children }: { label: string; side?: ReactNode; children: ReactNode }) {
  return (
    <section className="grid gap-2">
      <div className="flex items-center justify-between">
        <h3 className="m-0 text-caption font-semibold text-fg-dim">{label}</h3>
        {side}
      </div>
      {children}
    </section>
  );
}

function Facts({ rows }: { rows: [string, ReactNode][] }) {
  return (
    <dl className="m-0 grid grid-cols-[7.5rem_minmax(0,1fr)] gap-x-3 gap-y-1.5 text-body-sm">
      {rows.map(([label, value]) => (
        <div key={label} className="contents">
          <dt className="text-fg-dim">{label}</dt>
          <dd className="m-0 text-fg">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

const when = (iso: string) => `${formatDayMonth(new Date(iso))} ${formatClock(new Date(iso))}`;

export function AiRunDrawer({
  launch,
  costShown,
  onClose,
}: {
  launch: AiLaunch;
  costShown: boolean;
  onClose: () => void;
}) {
  const { t } = useLingui();
  const actions = useAiRunActions();
  const [costOpen, setCostOpen] = useState(costShown);
  const total = launch.slides.length;
  const failed = retryable(launch);
  const donePart = Math.round((100 * launch.done) / Math.max(1, total));
  const failedPart = Math.round((100 * launch.failed) / Math.max(1, total));
  const largest = Math.max(1, ...launch.classes.map((item) => item.count));
  const who = launch.on_upload ? t`on upload` : t`started by ${launch.started_by_name ?? ""}`;
  const [controlling, setControlling] = useState<string | null>(null);
  const control = async (kind: "resume" | "cancel", runId: string) => {
    setControlling(`${kind}:${runId}`);
    try {
      if (kind === "resume") await resumeModelRun(launch.project_id, runId);
      else await cancelModelRun(launch.project_id, runId);
      await actions.refresh();
    } finally {
      setControlling(null);
    }
  };
  return (
    <DrawerPanel
      label={t`${launch.model_title} run details`}
      title={`${launch.model_title} · ${total} ${total === 1 ? t`slide` : t`slides`}`}
      hint={
        <>
          <Link
            to="/projects/$projectId"
            params={{ projectId: launch.project_id }}
            className="text-fg-dim"
          >
            {launch.project_name}
          </Link>{" "}
          · {who}
        </>
      }
      width={540}
      onClose={onClose}
      testId="ai-run-drawer"
      actions={
        <>
          <Button
            size="icon-sm"
            variant="ghost"
            aria-label={t`Open in the viewer`}
            title={t`Open in the viewer`}
            render={<a href={actions.viewerHref(launch)} />}
            nativeButton={false}
          >
            <Icon name="popout" />
          </Button>
          {launch.result_set_ids.length > 0 ? (
            <Button
              size="icon-sm"
              variant="ghost"
              aria-label={t`Download results`}
              title={t`Download results`}
              busy={actions.downloading(launch)}
              onClick={() => void actions.download(launch)}
            >
              <Icon name="download" />
            </Button>
          ) : null}
          <Button
            size="icon-sm"
            variant="ghost"
            aria-label={t`Copy link`}
            title={t`Copy link`}
            busy={actions.copying(launch)}
            onClick={() => void actions.copyLink(launch)}
          >
            <Icon name="link" />
          </Button>
        </>
      }
      footer={
        <span className="flex w-full justify-end gap-2">
          {canRunAgain(launch) ? (
            <Button onClick={() => actions.runAgain(launch)}>
              <Trans>Run again</Trans>
            </Button>
          ) : null}
          {failed.length > 0 ? (
            <Button
              variant="primary"
              busy={actions.retrying(failed)}
              onClick={() => void actions.retry(launch.project_id, failed)}
            >
              {failed.length === 1
                ? t`Retry the failed slide`
                : t`Retry ${failed.length} failed slides`}
            </Button>
          ) : null}
        </span>
      }
    >
      <div className="grid gap-1.5">
        <div className="flex justify-between text-body-sm">
          <span className={launch.failed > 0 ? "text-warn" : "text-fg"}>
            {launch.failed > 0
              ? t`${launch.done} done, ${launch.failed} failed`
              : t`${launch.done} of ${total} done`}
          </span>
          {launch.finished_at ? (
            <span className="font-mono text-fg-dim">
              {t`finished`} {formatClock(new Date(launch.finished_at))}
            </span>
          ) : null}
        </div>
        <span className="flex h-1.5 overflow-hidden rounded-sm bg-chrome-3">
          <span className="bg-ok" style={{ width: `${donePart}%` }} />
          <span className="bg-warn" style={{ width: `${failedPart}%` }} />
        </span>
      </div>
      <Part label={t`Slides`}>
        <div className="grid">
          {launch.slides.map((slide) => {
            const name = slideName(slide, total);
            const look = slideStatusLook(slide);
            const detail =
              slide.status === "failed"
                ? look.text
                : foundText(slide.cells, slide.regions) || look.text;
            return (
              <div
                key={slide.run_id ?? slide.slide_id}
                data-testid="ai-run-drawer-slide"
                className="grid grid-cols-[2.75rem_minmax(0,1fr)_auto_4rem] items-center gap-2.5 border-b border-line py-1.5 text-body-sm last:border-b-0"
              >
                {slide.blinded ? (
                  <span aria-hidden="true" className="h-7.5 w-11 rounded bg-chrome-3" />
                ) : (
                  <SlideThumb
                    slideId={slide.slide_id}
                    file={slide.name ?? ""}
                    className="h-7.5 w-11 rounded object-cover"
                  />
                )}
                <span className="grid min-w-0 gap-0.5">
                  <a
                    href={actions.viewerHref(launch, slide)}
                    className="truncate font-medium text-fg"
                  >
                    {name}
                  </a>
                  <span
                    className={
                      slide.status === "failed"
                        ? "text-caption text-warn"
                        : "text-caption text-fg-dim"
                    }
                  >
                    {slide.blinded ? `${t`Blinded`} · ${detail}` : detail}
                  </span>
                </span>
                <span className="flex gap-0.5">
                  {slide.actions.includes("retry") ? (
                    <Button
                      size="icon-sm"
                      variant="ghost"
                      aria-label={t`Retry ${name}`}
                      title={t`Retry`}
                      busy={actions.retrying([slide])}
                      onClick={() => void actions.retry(launch.project_id, [slide])}
                    >
                      <Icon name="retry" />
                    </Button>
                  ) : null}
                  {slide.actions.includes("resume") && slide.run_id ? (
                    <Button
                      size="icon-sm"
                      variant="ghost"
                      aria-label={t`Resume ${name}`}
                      title={t`Resume`}
                      busy={controlling === `resume:${slide.run_id}`}
                      onClick={() => void control("resume", slide.run_id ?? "")}
                    >
                      <Icon name="next" />
                    </Button>
                  ) : null}
                  {slide.actions.includes("cancel") && slide.run_id ? (
                    <Button
                      size="icon-sm"
                      variant="ghost"
                      aria-label={t`Cancel ${name}`}
                      title={t`Cancel`}
                      busy={controlling === `cancel:${slide.run_id}`}
                      onClick={() => void control("cancel", slide.run_id ?? "")}
                    >
                      <Icon name="x-circle" />
                    </Button>
                  ) : null}
                  {slide.status === "done" || slide.status === "imported" ? (
                    <Button
                      size="icon-sm"
                      variant="ghost"
                      aria-label={t`Open ${name} in the viewer`}
                      title={t`Open in the viewer`}
                      render={<a href={actions.viewerHref(launch, slide)} />}
                      nativeButton={false}
                    >
                      <Icon name="popout" />
                    </Button>
                  ) : null}
                </span>
                <span className="text-right font-mono text-fg-dim">
                  {launch.source === "parfocal" ? formatCompute(slide.gpu_seconds) : ""}
                </span>
              </div>
            );
          })}
        </div>
      </Part>
      {launch.result_set_ids.length > 0 ? (
        <Part
          label={`${t`Results`}${foundText(launch.cells || null, launch.regions || null) ? ` · ${foundText(launch.cells || null, launch.regions || null)}` : ""}`}
          side={
            <a href={actions.viewerHref(launch)} className="text-caption text-accent">
              <Trans>Result set</Trans>
            </a>
          }
        >
          {launch.classes.map((item) => (
            <div
              key={item.name}
              className="grid grid-cols-[6rem_minmax(0,1fr)_4rem] items-center gap-2 text-body-sm"
            >
              <span>{item.name}</span>
              <span
                className="h-1.5 rounded-sm bg-accent"
                style={{ width: `${Math.round((100 * item.count) / largest)}%` }}
              />
              <span className="text-right font-mono text-fg-dim">{formatCount(item.count)}</span>
            </div>
          ))}
          {launch.tasks.length > 0 ? (
            <span className="text-body-sm text-fg-dim">
              <Trans>Used by</Trans>{" "}
              {launch.tasks.map((task, index) => (
                <span key={task.id}>
                  {index > 0 ? ", " : null}
                  <Link to="/tasks/$taskId" params={{ taskId: task.id }} className="text-fg">
                    {task.name}
                  </Link>
                </span>
              ))}
            </span>
          ) : null}
        </Part>
      ) : null}
      <Part label={t`Run`}>
        <Facts
          rows={[
            [t`Model`, [launch.model_title, launch.model_version].filter(Boolean).join(" ")],
            [t`Source`, sourceText(launch)],
            [
              t`Started`,
              `${when(launch.started_at)} ${launch.on_upload ? t`on upload` : (launch.started_by_name ?? "")}`,
            ],
            [
              t`Run ID`,
              <span key="id" className="font-mono text-caption">
                {launch.id}
              </span>,
            ],
          ]}
        />
      </Part>
      {launch.source !== "imported" ? (
        <Part label={t`Compute`}>
          <Facts
            rows={[
              [t`Time`, launch.source === "lab" ? t`External` : formatCompute(launch.gpu_seconds)],
              [t`GPU`, launch.gpus.join(", ") || (launch.source === "lab" ? t`Lab hardware` : "")],
              [t`Tiles`, launch.tiles === null ? "" : formatCount(launch.tiles)],
              [
                t`Cost`,
                costOpen ? (
                  costText(launch) || t`Not recorded`
                ) : (
                  <button
                    key="show"
                    type="button"
                    onClick={() => setCostOpen(true)}
                    className="cursor-pointer border-0 bg-transparent p-0 text-accent"
                  >
                    <Trans>Show</Trans>
                  </button>
                ),
              ],
            ]}
          />
        </Part>
      ) : null}
      <Part label={t`Activity`}>
        <ol className="m-0 grid list-none gap-1.5 p-0 text-body-sm text-fg-dim">
          {activityOf(launch).map((line) => (
            <li key={`${line.at}${line.text}`} className="grid grid-cols-[3.5rem_1fr] gap-2.5">
              <span className="font-mono">{formatClock(new Date(line.at))}</span>
              {line.text}
            </li>
          ))}
        </ol>
      </Part>
    </DrawerPanel>
  );
}
