import { Trans, useLingui } from "@lingui/react/macro";
import {
  type EstimateArea,
  getListModelRunsQueryKey,
  getListMyJobsQueryKey,
  type ProjectModel,
  type ProjectSlide,
  startModelRuns,
  useEstimateModelRun,
  useGetModelRunDefaults,
  useGetProject,
  useListProjectModels,
  useListProjectResultSets,
  useListProjectSlides,
} from "@parfocal/api-client";
import { FormField, TextFieldInput } from "@parfocal/ui/components/form-field";
import { Icon } from "@parfocal/ui/components/icon";
import { OutcomeRow } from "@parfocal/ui/components/model-picker";
import { RadioGroup, RadioRow } from "@parfocal/ui/components/radio-group";
import { SmallModal, SmallModalZone } from "@parfocal/ui/components/small-modal";
import { TokenField } from "@parfocal/ui/components/token-field";
import { useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { now } from "../../clock.ts";
import { RUN_NAME_MAX } from "../ai-runs/ai-runs-model.ts";
import { formatDayMonth } from "../format.ts";
import { failedToLoad } from "../load-failed.tsx";
import { LoadFailedModal } from "../load-failed-modal.tsx";
import { okData } from "../placeholder.tsx";
import { runEstimate } from "./model.ts";
import { slideItems, startingModel, startingSlides } from "./run-model-parts.ts";
import {
  areaBlockers,
  type CellArea,
  cellModels,
  colonTypers,
  mostSlidesInARun,
  newSetsText,
  outputBlockers,
  type PlannedRun,
  plannedRuns,
  qualityModels,
  startingFor,
  startingPicks,
  takesTumorAreas,
  tissueModels,
  tooManySlides,
  tumorModels,
} from "./run-outputs.ts";
import { RunOutputsZone } from "./run-outputs-zone.tsx";
import { type RunKeys, startPlanned } from "./start-planned.ts";

export type RunModelScene = "pick" | "menu" | "lab";

type RunModelWindowProps = {
  projectId: string;
  scene: RunModelScene;
  slideIds?: string[] | undefined;
  modelName?: string | undefined;
  onClose: () => void;
  onStarted: () => void;
};

export function RunModelWindow({
  projectId,
  scene,
  slideIds,
  modelName,
  onClose,
  onStarted,
}: RunModelWindowProps) {
  const { t } = useLingui();

  const projectQuery = useGetProject(projectId);
  const slidesQuery = useListProjectSlides(projectId);
  const modelsQuery = useListProjectModels(projectId);
  const defaultsQuery = useGetModelRunDefaults(projectId);
  const setsQuery = useListProjectResultSets(projectId);
  const project = okData(projectQuery.data);
  const slides = okData(slidesQuery.data);
  const models = okData(modelsQuery.data);
  const defaults = okData(defaultsQuery.data);
  const sets = okData(setsQuery.data) ?? [];
  const needed = [projectQuery, slidesQuery, modelsQuery, defaultsQuery, setsQuery];
  if (needed.some(failedToLoad)) {
    return (
      <LoadFailedModal
        heading={t`Run a model`}
        title={t`The model run could not load`}
        queries={needed}
        onClose={onClose}
      />
    );
  }
  if (!project || !slides || !models || !defaults) return null;
  const labModel = models.find((model) => model.host === "lab");
  return (
    <RunModelForm
      key={scene}
      projectLabel={t`In ${project.code} · ${project.name}`}
      projectId={projectId}
      slides={slides}
      models={models}
      setNames={new Map(sets.map((set) => [set.id, set.name]))}
      initialSlides={startingSlides(slideIds, defaults.slide_ids, slides)}
      slidesChosen={(slideIds?.length ?? 0) > 0}
      initialModel={startingModel(
        models,
        scene === "lab" && labModel
          ? labModel.id
          : (models.find((model) => model.name === modelName)?.id ?? defaults.model_id),
      )}
      menuOpen={scene === "menu"}
      onClose={onClose}
      onStarted={onStarted}
    />
  );
}

type RunModelFormProps = {
  projectLabel: string;
  projectId: string;
  slides: ProjectSlide[];
  models: ProjectModel[];
  setNames: Map<string, string>;
  initialSlides: string[];
  slidesChosen: boolean;
  initialModel: string | null;
  menuOpen: boolean;
  onClose: () => void;
  onStarted: () => void;
};

function useRunEstimate(
  projectId: string,
  model: ProjectModel | undefined,
  slides: ProjectSlide[],
  picked: string[],
  wanted: boolean,
  area: EstimateArea = "slide",
) {
  const projected = model?.seconds_per_mm2 != null ? model : undefined;
  const estimates = okData(
    useEstimateModelRun(
      projectId,
      projected?.name ?? "",
      { slide_id: picked, area },
      {
        query: {
          enabled:
            wanted &&
            projected !== undefined &&
            picked.length > 0 &&
            picked.length <= mostSlidesInARun,
        },
      },
    ).data,
  );
  const estimate = model
    ? runEstimate(
        model,
        picked.map((id) => slides.find((slide) => slide.id === id) ?? {}),
        now(),
        estimates,
        area,
      )
    : null;
  return { estimate, gaps: (estimates ?? []).map((item) => item.unknown_because) };
}

type AreaZoneProps = {
  area: CellArea;
  onArea: (area: CellArea) => void;
  areas: ReturnType<typeof runEstimate> | null;
  whole: ReturnType<typeof runEstimate> | null;
};

function AreaChoice({ area, onArea, areas, whole }: AreaZoneProps) {
  const { t } = useLingui();
  const cost = (estimate: ReturnType<typeof runEstimate> | null) =>
    estimate?.total == null
      ? t`Time and cost are not known yet.`
      : estimate.cost === null
        ? t`About ${estimate.total} min.`
        : t`About ${estimate.total} min and ${estimate.cost}.`;
  return (
    <RadioGroup
      aria-label={t`Where to find cells`}
      value={area}
      onValueChange={(next) => onArea(next === "slide" ? "slide" : "tumor-areas")}
    >
      <RadioRow
        value="tumor-areas"
        data-testid="area-tumor"
        title={t`Tumor areas`}
        text={t`Only where the latest tumor map of each slide flags tumor. ${cost(areas)}`}
      />
      <RadioRow
        value="slide"
        data-testid="area-slide"
        title={t`Whole slide`}
        text={t`All the tissue of each slide. ${cost(whole)}`}
      />
    </RadioGroup>
  );
}

type PlannedRowProps = {
  run: PlannedRun;
  estimate: ReturnType<typeof runEstimate> | null;
  pickedCount: number;
};

function PlannedRow({ run, estimate, pickedCount }: PlannedRowProps) {
  const { t } = useLingui();
  if (!estimate) return null;
  const what = run.what;
  const title = !pickedCount
    ? t`No slides picked yet`
    : estimate.total === null
      ? t`${what}: time and cost are not known yet`
      : estimate.cost === null
        ? t`${what}: about ${estimate.total} min, done around ${estimate.doneAround}`
        : t`${what}: about ${estimate.total} min and ${estimate.cost}, done around ${estimate.doneAround}`;
  return <OutcomeRow icon="calendar" title={title} detail={estimate.perSlide} />;
}

function RunModelForm({
  projectLabel,
  projectId,
  slides,
  models,
  setNames,
  initialSlides,
  slidesChosen,
  initialModel,
  menuOpen,
  onClose,
  onStarted,
}: RunModelFormProps) {
  const { t } = useLingui();
  const initial = models.find((item) => item.id === initialModel);
  const [picked, setPicked] = useState(initialSlides);
  const [picks, setPicks] = useState(() => startingPicks(initial));
  const [tumorId, setTumorId] = useState(() => startingFor(tumorModels(models), initial));
  const [cellId, setCellId] = useState(() => startingFor(cellModels(models), initial));
  const [tissueId, setTissueId] = useState(() => startingFor(tissueModels(models), initial));
  const [qualityId, setQualityId] = useState(() => startingFor(qualityModels(models), initial));
  const [colon, setColon] = useState(false);
  const [name, setName] = useState("");
  const [chosenArea, setArea] = useState<CellArea>("tumor-areas");
  const queryClient = useQueryClient();
  const [sending, setSending] = useState<"idle" | "busy" | "failed">("idle");
  const keys = useRef<RunKeys>(new Map());
  const tumor = tumorModels(models).find((item) => item.id === tumorId);
  const cells = cellModels(models).find((item) => item.id === cellId);
  const maps = {
    tissue: tissueModels(models).find((item) => item.id === tissueId),
    quality: qualityModels(models).find((item) => item.id === qualityId),
    colonTyper: colon ? colonTypers(models)[0] : undefined,
  };
  const tissueEstimate = useRunEstimate(projectId, maps.tissue, slides, picked, picks.tissue);
  const qualityEstimate = useRunEstimate(projectId, maps.quality, slides, picked, picks.quality);
  const primary = picks.outlines ? cells : picks.tumor ? tumor : undefined;
  const items = slideItems(slides, setNames, primary);
  const again = picked.some((id) => items.find((item) => item.id === id)?.end);
  const tumorEstimate = useRunEstimate(projectId, tumor, slides, picked, picks.tumor).estimate;
  const areaOffered = takesTumorAreas(cells);
  const area = areaOffered ? chosenArea : "slide";
  const tumorAreas = useRunEstimate(
    projectId,
    cells,
    slides,
    picked,
    picks.outlines && areaOffered,
    "tumor-areas",
  );
  const wholeEstimate = useRunEstimate(projectId, cells, slides, picked, picks.outlines).estimate;
  const cellEstimate = area === "tumor-areas" ? tumorAreas.estimate : wholeEstimate;
  const blockers = [
    ...tooManySlides(picked.length),
    ...outputBlockers(picked.length, picks, tumor, cells, maps),
    ...areaBlockers(area, picks, tumorAreas.gaps),
  ];
  const planned = plannedRuns(picked, picks, tumor, cells, area, maps);
  const estimateOf = (run: PlannedRun) =>
    run.model === tumor
      ? tumorEstimate
      : run.model === cells
        ? cellEstimate
        : run.model === maps.tissue
          ? tissueEstimate.estimate
          : qualityEstimate.estimate;
  const named = name.trim() ? { name: name.trim() } : {};
  const run = async () => {
    if (blockers.length > 0 || planned.length === 0 || sending === "busy") return;
    setSending("busy");
    const started = await startPlanned(
      planned.map((item) => item.draft),
      named,
      keys.current,
      (draft, key) => startModelRuns(projectId, draft, { headers: { "Idempotency-Key": key } }),
    );
    await queryClient.invalidateQueries({ queryKey: getListMyJobsQueryKey() });
    await queryClient.invalidateQueries({ queryKey: getListModelRunsQueryKey(projectId) });
    setSending(started ? "idle" : "failed");
    if (started) onStarted();
  };
  const names = planned.map((item) => item.model.title).join(" and ");
  return (
    <SmallModal
      open
      onOpenChange={(next) => (next ? undefined : onClose())}
      width={560}
      title={t`Run a model`}
      subtitle={projectLabel}
      hint={t`You can close this window. Jobs in the top bar shows how far it is.`}
      blockers={blockers}
      primaryBusy={sending === "busy"}
      error={
        sending === "failed"
          ? t`Not every run started. Press Run again to start the rest. A run that already started is not started or paid twice.`
          : undefined
      }
      primaryLabel={
        <>
          <Icon name="smart" />
          {picked.length
            ? t`Run on ${picked.length} slide${picked.length === 1 ? "" : "s"}`
            : t`Run`}
        </>
      }
      onPrimary={() => void run()}
    >
      <SmallModalZone title={t`Slides`}>
        <div className="grid gap-1.5">
          <TokenField
            label={t`Slides`}
            items={items}
            picked={picked}
            onPickedChange={setPicked}
            placeholder={t`Add slides by name or folder`}
            invalid={picked.length === 0}
          />
          <small className="flex justify-between gap-3 text-caption text-fg-dim">
            <span>
              {slidesChosen ? (
                <Trans>The slides you chose are picked.</Trans>
              ) : (
                <Trans>The slides without results are picked for you.</Trans>
              )}
            </span>
            {again ? (
              <span className="text-warn">
                <Trans>Runs again and adds a second set</Trans>
              </span>
            ) : null}
          </small>
        </div>
      </SmallModalZone>
      <SmallModalZone title={t`What to make`}>
        <RunOutputsZone
          models={models}
          picks={picks}
          onPicks={setPicks}
          tumorId={tumorId}
          onTumorId={setTumorId}
          cellId={cellId}
          onCellId={setCellId}
          tissueId={tissueId}
          onTissueId={setTissueId}
          qualityId={qualityId}
          onQualityId={setQualityId}
          colon={colon}
          onColon={setColon}
          menuOpen={menuOpen}
        />
      </SmallModalZone>
      {picks.outlines && areaOffered ? (
        <SmallModalZone title={t`Where to find cells`}>
          <AreaChoice
            area={area}
            onArea={setArea}
            areas={tumorAreas.estimate}
            whole={wholeEstimate}
          />
        </SmallModalZone>
      ) : null}
      <FormField
        label={t`Name`}
        optional
        help={
          planned.length > 1
            ? t`Every run you start here gets this name in AI runs. Left empty, each shows its model's name.`
            : t`Shown in AI runs, where you can change it later. Left empty, the run shows the model's name.`
        }
      >
        <TextFieldInput
          data-phi
          value={name}
          maxLength={RUN_NAME_MAX}
          onChange={(event) => setName(event.target.value)}
        />
      </FormField>
      <SmallModalZone title={t`What happens`}>
        <div className="grid gap-3">
          {planned.length ? (
            <OutcomeRow
              icon="layers"
              title={newSetsText(planned.length)}
              detail={t`Called ${names} · ${formatDayMonth(now())}. Result sets you already have stay as they are.`}
            />
          ) : null}
          {planned.map((item) => (
            <PlannedRow
              key={item.what}
              run={item}
              estimate={estimateOf(item)}
              pickedCount={picked.length}
            />
          ))}
          <OutcomeRow
            icon="bell"
            title={t`You get a notification when it is done`}
            detail={t`In the bell at the top, with a link to the slides.`}
          />
        </div>
      </SmallModalZone>
    </SmallModal>
  );
}
