import { Trans, useLingui } from "@lingui/react/macro";
import {
  type ModelRunDraft,
  startModelRuns,
  useEstimateModelRun,
  useListModelRuns,
  useListProjectModels,
  useListProjectSlides,
} from "@parfocal/api-client";
import { Button } from "@parfocal/ui/components/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@parfocal/ui/components/select";
import { useBusy } from "@parfocal/ui/hooks/use-busy";
import { useRef, useState } from "react";
import { now } from "../clock.ts";
import { runEstimate } from "../screens/jobs/model.ts";
import { okData } from "../screens/placeholder.tsx";
import { useDocked } from "./inspector-slots.tsx";
import {
  buildRunDraft,
  defaultRunOptions,
  nucleiDetector,
  type RunOptions,
  type RunScopeChoice,
  type ViewRect,
} from "./run-options.ts";

type StartRunPanelProps = {
  readonly projectId: string;
  readonly slideId: string;
  readonly currentView: () => ViewRect | null;
  readonly selection: ViewRect | null;
  readonly canTune: boolean;
  readonly taskId?: string | null;
  readonly onStarted: (runIds: readonly string[]) => void;
  readonly onLoadLast: () => Promise<boolean>;
};

type Notice = "none" | "failed" | "no-run" | "not-loaded" | "no-view";

function boxParams(selection: ViewRect | null) {
  if (selection === null) return null;
  const x = Math.max(0, Math.floor(selection.x));
  const y = Math.max(0, Math.floor(selection.y));
  const width = Math.max(1, Math.ceil(selection.x + selection.width) - x);
  const height = Math.max(1, Math.ceil(selection.y + selection.height) - y);
  return { area: "box" as const, x, y, width, height };
}

function Notices({ notice }: { notice: Notice }) {
  if (notice === "failed") return <Trans>The run could not start</Trans>;
  if (notice === "no-run") return <Trans>No earlier run on this slide</Trans>;
  if (notice === "not-loaded") return <Trans>The last run could not be loaded. Try again.</Trans>;
  if (notice === "no-view") return <Trans>Zoom to a part of the slide first</Trans>;
  return null;
}

export function StartRunPanel(props: StartRunPanelProps) {
  const { t } = useLingui();
  const docked = useDocked();
  const [options, setOptions] = useState<RunOptions>(defaultRunOptions);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const attempt = useRef<{ readonly draft: string; readonly key: string } | null>(null);
  const [loading, runLoad] = useBusy();
  const [notice, setNotice] = useState<Notice>("none");
  const model = okData(useListProjectModels(props.projectId).data)?.find(
    (item) => item.name === nucleiDetector,
  );

  const earlier = okData(
    useListModelRuns(
      props.projectId,
      { slide_id: props.slideId, status: ["done"], limit: 1 },
      { query: { staleTime: 0 } },
    ).data,
  );
  const slide = okData(useListProjectSlides(props.projectId).data)?.find(
    (item) => item.id === props.slideId,
  );
  const used: RunOptions = props.canTune
    ? {
        ...options,
        scope: options.scope === "selection" && props.selection === null ? "slide" : options.scope,
      }
    : defaultRunOptions;
  const box = used.scope === "selection" ? boxParams(props.selection) : null;
  const projected = model?.seconds_per_mm2 != null;
  const estimates = okData(
    useEstimateModelRun(
      props.projectId,
      model?.name ?? "",
      { slide_id: [props.slideId], ...(box ?? {}) },
      { query: { enabled: projected } },
    ).data,
  );
  const estimate = model
    ? runEstimate(model, [slide ?? {}], now(), estimates, box ? "box" : "slide")
    : null;

  const start = async () => {
    const draft: ModelRunDraft | null = buildRunDraft({
      slideId: props.slideId,
      options: used,
      view: used.scope === "view" ? props.currentView() : null,
      selection: props.selection,
      taskId: props.taskId ?? null,
    });
    if (draft === null) {
      setNotice("no-view");
      return;
    }
    setBusy(true);
    setNotice("none");
    try {
      const asked = JSON.stringify(draft);
      if (attempt.current?.draft !== asked) {
        attempt.current = { draft: asked, key: crypto.randomUUID() };
      }
      const response = await startModelRuns(props.projectId, draft, {
        headers: { "Idempotency-Key": attempt.current.key },
      });
      if (response.status === 201) {
        attempt.current = null;
        props.onStarted(response.data.map((run) => run.id));
      } else setNotice("failed");
    } catch {
      setNotice("failed");
    } finally {
      setBusy(false);
    }
  };

  const loadLast = async () => {
    const loaded = await props.onLoadLast().catch(() => null);
    setNotice(loaded === null ? "not-loaded" : loaded ? "none" : "no-run");
  };

  const scopeItems = [
    { value: "slide", label: t`Whole slide` },
    { value: "view", label: t`What I see now` },
    ...(props.taskId ? [{ value: "selection", label: t`The selected shapes` }] : []),
  ];
  const orderingItems = [
    { value: "raster", label: t`Left to right` },
    { value: "tumor-first", label: t`Tumor first` },
  ];

  return (
    <section
      aria-label={t`Find nuclei`}
      data-theme={docked ? undefined : "dark"}
      data-testid="start-run"
      className={
        docked
          ? "flex flex-col gap-2 rounded-zone border border-surf-edge bg-surf-section px-3 py-2 text-caption"
          : "pointer-events-auto absolute bottom-14 left-3 z-10 flex flex-col gap-2 rounded-md border border-line bg-chrome px-3 py-2 text-caption text-fg shadow-sm"
      }
    >
      <div className="flex items-center gap-2">
        <Button
          size="sm"
          variant="primary"
          data-testid="start-run-find"
          disabled={loading}
          busy={busy}
          onClick={() => void start()}
        >
          <Trans>Find nuclei</Trans>
        </Button>
        <Button
          size="sm"
          data-testid="start-run-load"
          disabled={busy}
          busy={loading}
          onClick={() => void runLoad(loadLast)}
        >
          <Trans>Load last run</Trans>
        </Button>
        {props.canTune ? (
          <Button
            size="sm"
            variant="ghost"
            data-testid="start-run-options"
            aria-expanded={open}
            onClick={() => setOpen((before) => !before)}
          >
            <Trans>Options</Trans>
          </Button>
        ) : null}
      </div>
      {earlier && earlier.length > 0 ? (
        <span className="text-fg-dim" data-testid="start-run-finished">
          <Trans>A run finished on this slide. Load last run shows it.</Trans>
        </span>
      ) : null}
      {model ? (
        <span className="text-fg-dim" data-testid="start-run-model">
          {estimate?.total == null ? (
            estimate?.perSlide
          ) : estimate.cost === null ? (
            <Trans>
              {model.title}: about {estimate.total} min for this slide. {estimate.perSlide}
            </Trans>
          ) : (
            <Trans>
              {model.title}: about {estimate.total} min and {estimate.cost} for this slide.{" "}
              {estimate.perSlide}
            </Trans>
          )}
        </span>
      ) : null}
      {props.canTune && open ? (
        <div className="flex flex-col gap-2" data-testid="start-run-options-body">
          <div className="flex items-center justify-between gap-2">
            <span>
              <Trans>Scope</Trans>
            </span>
            <Select
              value={used.scope}
              onValueChange={(next) =>
                setOptions({ ...options, scope: String(next) as RunScopeChoice })
              }
              items={scopeItems}
            >
              <SelectTrigger size="sm" aria-label={t`Scope`} data-testid="start-run-scope">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="slide">
                  <Trans>Whole slide</Trans>
                </SelectItem>
                <SelectItem value="view">
                  <Trans>What I see now</Trans>
                </SelectItem>
                {props.taskId ? (
                  <SelectItem value="selection" disabled={props.selection === null}>
                    <Trans>The selected shapes</Trans>
                  </SelectItem>
                ) : null}
              </SelectContent>
            </Select>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span>
              <Trans>Order</Trans>
            </span>
            <Select
              value={options.ordering}
              onValueChange={(next) =>
                setOptions({
                  ...options,
                  ordering: next === "tumor-first" ? "tumor-first" : "raster",
                })
              }
              items={orderingItems}
            >
              <SelectTrigger size="sm" aria-label={t`Order`} data-testid="start-run-ordering">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="raster">
                  <Trans>Left to right</Trans>
                </SelectItem>
                <SelectItem value="tumor-first">
                  <Trans>Tumor first</Trans>
                </SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
      ) : null}
      <span role="status" data-testid="start-run-notice">
        <Notices notice={notice} />
      </span>
    </section>
  );
}
