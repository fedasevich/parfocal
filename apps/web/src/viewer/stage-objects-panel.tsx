import { Trans, useLingui } from "@lingui/react/macro";
import type { ReviewObject } from "@parfocal/api-client";
import { Button } from "@parfocal/ui/components/button";
import { UnsureZoneList } from "@parfocal/ui/components/findings-panel";
import { Keycap } from "@parfocal/ui/components/keycap";
import { Skeleton } from "@parfocal/ui/components/skeleton";
import { Zone } from "@parfocal/ui/components/zone";
import { type ReactNode, useState } from "react";
import { OutlineShape } from "../annotations/outline-shape.tsx";
import { thumbPathOfRing } from "../annotations/outline-thumb.ts";
import { cellCropUrl } from "../screens/cell-crop-url.ts";
import { usePeople } from "../screens/people.ts";
import type { ReviewConfidence } from "../screens/review/ai-wording.ts";
import { cardText, showsClaim } from "../screens/review/decision-style.ts";
import type { ReviewSession } from "../screens/review/review-data.ts";
import { type Answer, countAnswers, reasonLabelsOf } from "../screens/review/review-state.ts";
import { useCropPicture } from "../screens/review/use-crop-picture.ts";
import { useSetName } from "../screens/review/use-set-name.ts";
import {
  AiSays,
  type ListFilter,
  ObjectList,
  ObjectsSummary,
} from "../screens/review/viewer-frame.tsx";
import { MeasurementFoot, ObjectFoot } from "../screens/viewer/objects-panel.tsx";
import { DockCard } from "./inspector-slots.tsx";
import type { SampledPlaces, ZoneRest } from "./sampled-places.ts";
import type { StageRuler } from "./stage-measurements.tsx";
import { answerOfDecision } from "./stage-object-notes.tsx";
import { useReviewConfidence } from "./use-score-hidden.ts";

const closedNote = { open: false, reasons: [], text: "" };

export function reviewConfidenceOf(session: ReviewSession): ReviewConfidence {
  const hidden = session.display?.locks.some(
    (lock) => lock.setting === "confidence" && String(lock.value) === "hidden",
  );
  return hidden ? "hidden" : "number";
}

export function sessionAnswer(session: ReviewSession) {
  const byId = new Map(session.objects.map((item) => [item.object, item]));
  return (object: string): Answer | undefined => {
    const decision = session.decisions.get(object);
    if (!decision) return undefined;
    return {
      ...answerOfDecision(decision),
      reasons: reasonLabelsOf(decision, byId.get(object), session.classes),
    };
  };
}

function CellCrop({ slideId, cell }: { slideId: string; cell: ReviewObject }) {
  const { t } = useLingui();
  const url = cellCropUrl(slideId, cell.number);
  const picture = useCropPicture(url);
  if (picture === "loading") {
    return (
      <span
        data-testid="object-foot-crop-loading"
        role="img"
        aria-label={t`The image of cell ${cell.object} is loading`}
      >
        <Skeleton className="size-20 rounded-ctl" />
      </span>
    );
  }
  if (picture === "missing") {
    const shape = thumbPathOfRing(cell.outline);
    return (
      <span
        data-testid="object-foot-crop-missing"
        role="img"
        aria-label={
          shape === null ? t`No image of cell ${cell.object}` : t`Outline of cell ${cell.object}`
        }
        className="grid size-20 place-items-center rounded-ctl border border-dashed border-line bg-chrome-2 text-fg-dim"
      >
        {shape === null ? null : (
          <OutlineShape path={shape} className="size-14" testId="object-foot-outline" />
        )}
      </span>
    );
  }
  return (
    <img
      key={url}
      data-testid="object-foot-crop"
      src={url}
      alt={t`Cell ${cell.object}`}
      className="size-20 rounded-ctl border border-line object-cover"
    />
  );
}

function ZoneRestButton({ count, onRest }: ZoneRest) {
  const { t } = useLingui();
  return (
    <Button
      size="sm"
      className="w-fit"
      disabled={onRest === undefined}
      title={
        onRest === undefined
          ? t`Every cell of this zone has an answer`
          : t`Agrees with the AI on the ${count} open cells of this zone`
      }
      onClick={onRest}
    >
      <Trans>Rest look right</Trans> <Keycap keys="⇧K" action="drest" size="sm" />
    </Button>
  );
}

export function StageObjectsPanel({
  tables = null,
  places,
  zoneRest,
  session,
  current,
  onPick,
  onAnswer,
  onNote,
  onOpenCells,
  cellTyped,
  rulers = [],
  onRemoveRuler,
  answersOff,
  readOnly = false,
}: {
  tables?: ReactNode;
  places?: SampledPlaces | undefined;
  zoneRest?: ZoneRest | undefined;
  session: ReviewSession;
  current: string | null;
  onPick: (object: string | null) => void;
  onAnswer: (object: ReviewObject, raw: string) => void;
  onNote: (object: string) => void;
  onOpenCells: () => void;
  cellTyped: boolean;
  rulers?: readonly StageRuler[];
  onRemoveRuler?: (ruler: StageRuler) => void;
  answersOff?: string | undefined;
  readOnly?: boolean;
}) {
  const { t } = useLingui();
  const person = usePeople();
  const setName = useSetName(session);
  const [filter, setFilter] = useState<ListFilter>("all");
  const objects = session.objects;
  const answer = sessionAnswer(session);
  const counts = countAnswers(objects, answer);
  const chosen = useReviewConfidence();
  const locked = reviewConfidenceOf(session);
  const confidence = locked === "hidden" ? locked : chosen;
  const claimHidden = !showsClaim(session.style);
  const slideLabel = session.slideName.split(" · ")[0] ?? "";
  const currentItem = objects.find((item) => item.object === current);
  const firstOpen = objects.find((item) => answer(item.object) === undefined)?.object;
  const hasCells = objects.some((item) => item.kind === "cell");
  const ruler = rulers.find((item) => item.label === current);
  const foot = ruler ? (
    <div data-testid="object-foot" data-object={ruler.label}>
      <MeasurementFoot
        object={ruler.label}
        mm={0}
        across=""
        length={ruler.length}
        onClose={() => onPick(null)}
        onRemove={() => {
          onPick(null);
          onRemoveRuler?.(ruler);
        }}
      />
    </div>
  ) : currentItem ? (
    <div data-testid="object-foot" data-object={currentItem.object} className="grid gap-2.5">
      {currentItem.kind === "cell" ? (
        <CellCrop slideId={session.slideId} cell={currentItem} />
      ) : null}
      <ObjectFoot
        object={currentItem}
        text={cardText(session.style, currentItem, confidence)}
        style={session.style}
        classes={session.classes}
        answer={answer(currentItem.object)}
        disabledReason={answersOff}
        author={person(session.meId)}
        note={closedNote}
        saveOffReason={undefined}
        onNote={() => onNote(currentItem.object)}
        onSaveNote={() => onNote(currentItem.object)}
        onAnswer={(raw) => onAnswer(currentItem, raw)}
        onClose={() => onPick(null)}
        cellButtons={!cellTyped}
        readOnly={readOnly}
      />
    </div>
  ) : firstOpen ? (
    <Button variant="primary" className="w-full" onClick={() => onPick(firstOpen)}>
      <Trans>Go to {firstOpen}, the first open object</Trans>
    </Button>
  ) : null;
  return (
    <>
      <Zone title={t`Object list`} aria-label={t`Object list`} className="p-3">
        {tables}
        <ObjectList
          objects={objects}
          counts={counts}
          answer={answer}
          current={current ?? undefined}
          onPick={onPick}
          filter={filter}
          onFilterChange={setFilter}
          showScore={confidence !== "hidden" && !claimHidden}
          claimHidden={claimHidden}
          confidence={confidence}
          added={session.added.map((item) => ({
            object: item.object,
            size: "",
            note: item.note,
          }))}
          {...(hasCells ? { onOpenCells } : {})}
          measurements={rulers.map((item) => ({
            object: item.label,
            mm: 0,
            across: "",
            length: item.length,
          }))}
        />
      </Zone>
      <ObjectsSummary
        slideLabel={slideLabel}
        counts={counts}
        added={session.added.map((item) => item.object)}
      />
      <AiSays
        setName={setName}
        objects={[...objects, ...session.mergedAway]}
        drawnTask={session.task?.drawn}
        claimHidden={claimHidden}
      />
      {places === undefined ? null : (
        <UnsureZoneList
          zones={
            confidence === "hidden"
              ? places.zones.map((zone) => ({ ...zone, certainty: null }))
              : places.zones
          }
          open={places.open}
          foot={zoneRest === undefined ? null : <ZoneRestButton {...zoneRest} />}
          onOpen={(id) => {
            places.onOpen(id);
            const first = places.zones.find((zone) => zone.id === id)?.firstOpen;
            if (first !== undefined) onPick(first);
          }}
        />
      )}
      {foot === null ? null : (
        <DockCard section="foot">
          <div data-testid="objects-foot">{foot}</div>
        </DockCard>
      )}
    </>
  );
}
