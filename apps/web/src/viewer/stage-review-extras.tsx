import { useLingui } from "@lingui/react/macro";
import { Button } from "@parfocal/ui/components/button";
import { lazy, Suspense, useState } from "react";
import { asksAboutClaim } from "../screens/review/decision-style.ts";
import type { ReviewSession } from "../screens/review/review-data.ts";
import { correctionsBeforeLearning, typeLabelsOf } from "./learner-offer.ts";

const StageModelWarnings = lazy(() =>
  import("./stage-ai-record.tsx").then((module) => ({ default: module.StageModelWarnings })),
);

const StageAiRecord = lazy(() =>
  import("./stage-ai-record.tsx").then((module) => ({ default: module.StageAiRecord })),
);

const StageObjectTable = lazy(() =>
  import("./stage-object-table.tsx").then((module) => ({ default: module.StageObjectTable })),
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
  guided,
  teachable,
  decided,
  current,
  cutoff,
  showScore,
  onPick,
  onRetype,
}: {
  session: ReviewSession;
  recordOf: string | null;
  guided: boolean;
  teachable: boolean;
  decided: ReadonlySet<string>;
  current: string | null;
  cutoff: number;
  showScore: boolean;
  onPick: (object: string) => void;
  onRetype: (object: string, typeId: string, next: string | null) => void;
}) {
  const { t } = useLingui();
  const [tableOpen, setTableOpen] = useState(false);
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
