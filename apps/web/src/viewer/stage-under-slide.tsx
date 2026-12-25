import { useLingui } from "@lingui/react/macro";
import type { ReviewObject } from "@parfocal/api-client";
import { DecisionButtons } from "@parfocal/ui/components/decision-buttons";
import type { ReviewSession } from "../screens/review/review-data.ts";
import { answerFromDecision } from "../screens/review/review-state.ts";
import { DockCard } from "./inspector-slots.tsx";

export function StageUnderSlide({
  session,
  object,
  disabled,
  onAnswer,
}: {
  session: ReviewSession;
  object: ReviewObject;
  disabled: boolean;
  onAnswer: (raw: string) => void;
}) {
  const { t } = useLingui();
  const { style, classes } = session;
  const decision = session.decisions.get(object.object);
  const kept =
    decision === undefined ? undefined : answerFromDecision(decision, style, object, classes);
  return (
    <DockCard section="under-slide">
      <div
        data-testid="under-slide-buttons"
        className="flex justify-center border-t border-line bg-chrome px-4 py-3"
      >
        <DecisionButtons
          className="w-full max-w-180"
          decisionStyle={style.kind}
          size="compact"
          value={kept?.raw}
          onValueChange={onAnswer}
          classes={classes}
          aiClass={object.class_name}
          range={{ agreeFrom: style.agreeFrom, disagreeTo: style.disagreeTo }}
          disabled={disabled}
          label={t`Your answer on ${object.object}`}
        />
      </div>
    </DockCard>
  );
}
