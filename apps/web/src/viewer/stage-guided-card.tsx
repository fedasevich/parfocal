import { Trans, useLingui } from "@lingui/react/macro";
import type { ReviewObject } from "@parfocal/api-client";
import { Button } from "@parfocal/ui/components/button";
import { Icon } from "@parfocal/ui/components/icon";
import { Keycap } from "@parfocal/ui/components/keycap";
import { TextLink } from "@parfocal/ui/components/text-link";
import { type ReactNode, useEffect, useMemo, useRef } from "react";
import { takesReasons } from "../screens/review/decision-mapping.ts";
import { cardText } from "../screens/review/decision-style.ts";
import { disagreeOptions } from "../screens/review/disagree-reasons.ts";
import type { EditShape } from "../screens/review/edit-steps.ts";
import { noteAction } from "../screens/review/note-key.ts";
import { ObjectCard, ObjectDots } from "../screens/review/object-card.tsx";
import { ObjectEditHistory, useObjectEditHistory } from "../screens/review/object-edit-history.tsx";
import { nextObjectAction, previousObjectAction } from "../screens/review/object-keys.ts";
import type { ReviewSession } from "../screens/review/review-data.ts";
import { answerFromDecision } from "../screens/review/review-state.ts";
import { DockCard } from "./inspector-slots.tsx";
import { useReviewConfidence } from "./use-score-hidden.ts";

export type GuidedFix = {
  readonly open: boolean;
  readonly editing: boolean;
  readonly offered: boolean;
  readonly shapeable: boolean;
  readonly onEditShape: (() => void) | null;
  readonly typePicker: ReactNode;
  readonly onReason: (reason: string) => void;
  readonly onBack: () => void;
  readonly onFix: (what: string) => void;
};

const noFix: GuidedFix = {
  open: false,
  editing: false,
  offered: false,
  shapeable: false,
  onEditShape: null,
  typePicker: null,
  onReason: () => undefined,
  onBack: () => undefined,
  onFix: () => undefined,
};

export function StageGuidedCard({
  session,
  object,
  position,
  coach,
  stepTip,
  onAnswer,
  onJump,
  onPrevious,
  onSkip,
  onNote,
  onAddMissed,
  addingMissed = false,
  answersOff,
  readOnly = false,
  answersBelow = false,
  fix = noFix,
  micronsPerPixel,
  onPointEdit,
}: {
  session: ReviewSession;
  object: ReviewObject;
  position: number;
  coach: ReactNode;
  stepTip: ReactNode;
  onAnswer: (raw: string) => void;
  onJump: (object: string) => void;
  onPrevious: () => void;
  onSkip: () => void;
  onNote: () => void;
  onAddMissed?: (() => void) | undefined;
  addingMissed?: boolean;
  answersOff?: string | undefined;
  readOnly?: boolean;
  answersBelow?: boolean;
  fix?: GuidedFix;
  micronsPerPixel: number | null;
  onPointEdit: (shape: EditShape) => void;
}) {
  const { t } = useLingui();
  const confidence = useReviewConfidence();
  const objects = session.objects;
  const objectById = useMemo(() => new Map(objects.map((item) => [item.object, item])), [objects]);
  const answer = (id: string) => {
    const decision = session.decisions.get(id);
    return decision === undefined
      ? undefined
      : answerFromDecision(decision, session.style, objectById.get(id), session.classes);
  };
  const kept = answer(object.object);
  const history = useObjectEditHistory(session.taskId, session.slideId, object.object);
  const note = kept ? (
    <TextLink tone="quiet" onClick={onNote}>
      <Icon name="comment" />
      {kept.note || kept.reasons.length ? <Trans>Decision notes</Trans> : <Trans>Add a note</Trans>}
      <Keycap action={noteAction} size="sm" />
    </TextLink>
  ) : null;
  const fixesShown = !readOnly && answersOff === undefined;
  const redoOffered =
    fixesShown && !fix.editing && fix.offered && takesReasons(kept?.value, kept?.raw);
  const editShape = fixesShown ? fix.onEditShape : null;
  const boundary = disagreeOptions(object.kind, object.class_name, session.classes).find(
    (option) => option.code === "boundary_off",
  )?.label;
  const boundaryOff = boundary !== undefined && (kept?.reasons.includes(boundary) ?? false);
  const fixRow =
    redoOffered || editShape !== null ? (
      <div data-testid="object-fix-row" className="flex flex-wrap items-center gap-2">
        {editShape === null ? null : (
          <Button onClick={editShape}>
            <Icon name="poly" />
            {boundaryOff ? <Trans>Adjust the outline</Trans> : <Trans>Edit shape</Trans>}
            <Keycap keys="↵" size="sm" />
          </Button>
        )}
        {redoOffered ? (
          <>
            {editShape === null ? (
              <Button onClick={() => fix.onFix("outline")}>
                <Icon name="pen" />
                {boundaryOff ? (
                  <Trans>Adjust the outline</Trans>
                ) : (
                  <Trans>Redraw the outline</Trans>
                )}
              </Button>
            ) : null}
            <Button onClick={() => fix.onFix("type")}>
              <Icon name="pen" />
              <Trans>Change the type</Trans>
            </Button>
          </>
        ) : null}
      </div>
    ) : null;
  const card = useRef<HTMLDivElement>(null);
  const followed = useRef({ object: object.object, open: fix.open });
  useEffect(() => {
    const before = followed.current;
    followed.current = { object: object.object, open: fix.open };
    if (before.object !== object.object || before.open || !fix.open) return;
    card.current?.querySelector('[data-part="why"]')?.scrollIntoView({ block: "nearest" });
  }, [object.object, fix.open]);
  return (
    <div
      ref={card}
      data-testid="stage-review-object"
      data-object={object.object}
      data-decision={kept?.value ?? ""}
      data-current="true"
      className="flex flex-col gap-3"
    >
      <ObjectCard
        position={position}
        total={objects.length}
        object={object}
        dots={
          <ObjectDots
            regions={objects.filter((item) => item.kind === "region")}
            cells={objects.filter((item) => item.kind === "cell")}
            current={object.object}
            answer={answer}
            skipped={[]}
            onJump={onJump}
          />
        }
        text={cardText(session.style, object, confidence)}
        style={session.style}
        classes={session.classes}
        answer={kept}
        pending={null}
        lockLine={
          answersOff === undefined ? null : { icon: "lock", text: answersOff, tone: "lock" }
        }
        disabled={answersOff !== undefined}
        answersElsewhere={readOnly || answersBelow}
        readOnly={readOnly}
        disagreeOpen={fix.open && !readOnly}
        editing={fix.editing}
        note={note}
        coach={coach}
        history={
          <ObjectEditHistory
            key={object.object}
            object={object.object}
            versions={history}
            classes={session.classes}
            micronsPerPixel={micronsPerPixel}
            meId={session.meId}
            drawn={object.drawn ?? false}
            blinded={session.task?.blinded ?? true}
            onPoint={onPointEdit}
          />
        }
        onAnswer={onAnswer}
        onReason={fix.onReason}
        onBackToAnswers={fix.onBack}
        onFix={fix.onFix}
        typePicker={fix.typePicker}
        placeAnswers={(answers) => <DockCard section="foot">{answers}</DockCard>}
        fixRow={fixRow}
        redrawPoints={null}
        onFinishRedraw={() => undefined}
        onCancelRedraw={() => undefined}
        fixes={fix.shapeable ? ["shape", "outline", "type"] : ["outline", "type"]}
        onAddMissed={onAddMissed}
        addingMissed={addingMissed}
      />
      {stepTip}
      {fix.editing ? null : (
        <DockCard section="foot" order={1}>
          <div data-part="moving" className="flex items-center justify-between">
            <Button
              variant="ghost"
              disabled={position <= 1}
              title={position <= 1 ? t`This is the first object` : undefined}
              onClick={onPrevious}
            >
              <Icon name="back" />
              <Trans>Previous</Trans>
              <Keycap action={previousObjectAction} size="sm" />
            </Button>
            <Button variant="primary" onClick={onSkip}>
              {kept ? t`Next` : t`Skip for now`}
              <Keycap action={nextObjectAction} size="sm" />
              <Icon name="next" />
            </Button>
          </div>
        </DockCard>
      )}
    </div>
  );
}
