import { useLingui } from "@lingui/react/macro";
import type { RegionMeasurement } from "@parfocal/api-client";
import { Zone, ZonePart } from "@parfocal/ui/components/zone";
import { lazy, Suspense, useCallback, useState } from "react";
import type { ReviewSession } from "../screens/review/review-data.ts";
import { correctionsBeforeLearning, typeLabelsOf } from "./learner-offer.ts";
import { TableToggle } from "./region-tables.tsx";
import { guidedZoomLimit } from "./stage-geometry.ts";
import type { ViewerEngine } from "./viewer-engine.ts";

const StageModelWarnings = lazy(() =>
  import("./stage-ai-record.tsx").then((module) => ({ default: module.StageModelWarnings })),
);

const StageAiRecord = lazy(() =>
  import("./stage-ai-record.tsx").then((module) => ({ default: module.StageAiRecord })),
);

const StageObjectTable = lazy(() =>
  import("./stage-object-table.tsx").then((module) => ({ default: module.StageObjectTable })),
);

const StageRegionTable = lazy(() =>
  import("./stage-region-table.tsx").then((module) => ({ default: module.StageRegionTable })),
);

const StageLearner = lazy(() =>
  import("./stage-learner.tsx").then((module) => ({ default: module.StageLearner })),
);

export function StageRecordPart({ recordOf }: { recordOf: string | null }) {
  if (recordOf === null) return null;
  return (
    <Suspense fallback={null}>
      <StageAiRecord resultSetId={recordOf} />
    </Suspense>
  );
}

export function StageReviewExtras({
  session,
  recordOf,
  teachable,
  decided,
  current,
  onPick,
  onRetype,
}: {
  session: ReviewSession;
  recordOf: string | null;
  teachable: boolean;
  decided: ReadonlySet<string>;
  current: string | null;
  onPick: (object: string) => void;
  onRetype: (object: string, typeId: string, next: string | null) => void;
}) {
  const taught = typeLabelsOf(session);
  const learning =
    recordOf !== null && teachable && taught.corrections >= correctionsBeforeLearning;
  return (
    <>
      {recordOf === null ? null : (
        <Suspense fallback={null}>
          <StageModelWarnings resultSetId={recordOf} objects={session.objects} />
        </Suspense>
      )}
      {learning ? (
        <Suspense fallback={null}>
          <StageLearner
            slideId={session.slideId}
            taught={taught}
            decided={decided}
            current={current}
            onPick={onPick}
            onRetype={onRetype}
          />
        </Suspense>
      ) : null}
    </>
  );
}

export function StageTables({
  engine,
  session,
  recordOf,
  current,
  cutoff,
  showScore,
  onPick,
  onPoint,
}: {
  engine: ViewerEngine;
  session: ReviewSession;
  recordOf: string | null;
  current: string | null;
  cutoff: number;
  showScore: boolean;
  onPick: (object: string) => void;
  onPoint: (object: string | null) => void;
}) {
  const { t } = useLingui();
  const [tableOpen, setTableOpen] = useState(false);
  const [regionsOpen, setRegionsOpen] = useState(false);
  const [flown, setFlown] = useState<{ number: number; from: string | null } | null>(null);
  const currentRegion = /^T\d+$/.test(current ?? "") ? Number(current?.slice(1)) : null;
  const goToRegion = (row: RegionMeasurement) => {
    if (session.objects.some((item) => item.object === row.object)) {
      setFlown(null);
      onPick(row.object);
      return;
    }
    setFlown({ number: row.number, from: current });
    void engine.flyToArea(row, guidedZoomLimit);
  };
  const point = useCallback(
    (row: RegionMeasurement | null) => onPoint(row?.object ?? null),
    [onPoint],
  );
  return (
    <>
      <Zone data-testid="stage-tables" className="px-(--pad-zone) py-3">
        <ZonePart label={t`Tables under the slide`} className="gap-2">
          <div className="grid grid-cols-[repeat(auto-fit,minmax(7.5rem,1fr))] gap-2">
            <TableToggle open={tableOpen} onToggle={() => setTableOpen((open) => !open)}>
              {t`Object table`}
            </TableToggle>
            {recordOf === null ? null : (
              <TableToggle open={regionsOpen} onToggle={() => setRegionsOpen((open) => !open)}>
                {t`Region table`}
              </TableToggle>
            )}
          </div>
        </ZonePart>
      </Zone>
      {recordOf !== null && regionsOpen ? (
        <Suspense fallback={null}>
          <StageRegionTable
            resultSetId={recordOf}
            selected={flown !== null && flown.from === current ? flown.number : currentRegion}
            onPick={goToRegion}
            onPoint={point}
            onClose={() => setRegionsOpen(false)}
          />
        </Suspense>
      ) : null}
      {tableOpen ? (
        <Suspense fallback={null}>
          <StageObjectTable
            session={session}
            current={current}
            cutoff={cutoff}
            showScore={showScore}
            onPick={onPick}
          />
        </Suspense>
      ) : null}
    </>
  );
}
