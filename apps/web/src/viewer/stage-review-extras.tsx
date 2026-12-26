import { useLingui } from "@lingui/react/macro";
import type { RegionMeasurement } from "@parfocal/api-client";
import { Button } from "@parfocal/ui/components/button";
import { lazy, Suspense, useCallback, useState } from "react";
import { asksAboutClaim } from "../screens/review/decision-style.ts";
import type { ReviewSession } from "../screens/review/review-data.ts";
import { correctionsBeforeLearning, typeLabelsOf } from "./learner-offer.ts";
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
  engine,
  session,
  recordOf,
  guided,
  teachable,
  decided,
  current,
  cutoff,
  showScore,
  onPick,
  onPoint,
  onRetype,
}: {
  engine: ViewerEngine;
  session: ReviewSession;
  recordOf: string | null;
  guided: boolean;
  teachable: boolean;
  decided: ReadonlySet<string>;
  current: string | null;
  cutoff: number;
  showScore: boolean;
  onPick: (object: string) => void;
  onPoint: (object: string | null) => void;
  onRetype: (object: string, typeId: string, next: string | null) => void;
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
  const taught = typeLabelsOf(session);
  const learning =
    recordOf !== null && teachable && taught.corrections >= correctionsBeforeLearning;
  const tableOffered = !guided && asksAboutClaim(session.style);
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
      {tableOffered ? (
        <Button
          size="sm"
          className="w-fit"
          variant={tableOpen ? "selected" : "secondary"}
          aria-pressed={tableOpen}
          onClick={() => setTableOpen((open) => !open)}
        >
          {t`Object table`}
        </Button>
      ) : null}
      {tableOffered && recordOf !== null ? (
        <Button
          size="sm"
          className="w-fit"
          variant={regionsOpen ? "selected" : "secondary"}
          aria-pressed={regionsOpen}
          onClick={() => setRegionsOpen((open) => !open)}
        >
          {t`Region table`}
        </Button>
      ) : null}
      {tableOffered && recordOf !== null && regionsOpen ? (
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
      {tableOffered && tableOpen ? (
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
