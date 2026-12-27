import { Trans, useLingui } from "@lingui/react/macro";
import {
  type ReviewTaskDetail,
  useGetReviewTaskStates,
  useGetTaskEvaluation,
} from "@parfocal/api-client";
import { BlindFirstSwitch } from "@parfocal/ui/components/annotate-task";
import { CountsAsLine } from "@parfocal/ui/components/counts-as";
import { NumberStepper } from "@parfocal/ui/components/number-stepper";
import { Hint, Zone } from "@parfocal/ui/components/zone";
import { useState } from "react";
import { styleNameFor } from "../evaluation/numbers.ts";
import { okData } from "../placeholder.tsx";
import {
  type Range,
  type Recount,
  recountOf,
  sameRange,
  splitOf,
} from "../project/task-settings-model.ts";
import { toReviewStyle } from "../review/decision-mapping.ts";

export type Rules = {
  signedOff: boolean;
  source: "ai" | "drawn";
  kind: ReturnType<typeof toReviewStyle>["kind"];
  question: string | null;
  editable: boolean;
  range: Range;
  setRange: (range: Range) => void;
  storedRange: Range;
  rangeDirty: boolean;
  recount: Recount;
  answers: Record<string, number>;
  overlap: number;
  setOverlap: (value: number) => void;
  overlapDirty: boolean;
  blindFirst: boolean;
  setBlindFirst: (value: boolean) => void;
  blindFirstDirty: boolean;
};

export function useRules(task: ReviewTaskDetail): Rules {
  const signedOff = okData(useGetReviewTaskStates(task.id).data)?.signed_off_at != null;
  const evaluation = okData(
    useGetTaskEvaluation(task.id, { query: { enabled: task.kind !== "count" } }).data,
  );
  const stored = toReviewStyle(task.decision);
  const storedRange: Range = { agreeFrom: stored.agreeFrom, disagreeTo: stored.disagreeTo };
  const [pickedRange, setRange] = useState<Range | null>(null);
  const [pickedOverlap, setOverlap] = useState<number | null>(null);
  const [pickedBlindFirst, setBlindFirst] = useState<boolean | null>(null);
  const range = pickedRange ?? storedRange;
  const overlap = pickedOverlap ?? task.outline_overlap ?? 60;
  const blindFirst = pickedBlindFirst ?? task.blind_first ?? false;
  const answers = evaluation?.decisions.answers ?? {};
  return {
    signedOff,
    source: evaluation?.ai_result === false ? "drawn" : "ai",
    kind: stored.kind,
    question: stored.question,
    editable: stored.kind === "certainty" && !signedOff,
    range,
    setRange,
    storedRange,
    rangeDirty: !sameRange(range, storedRange),
    recount: recountOf(answers, storedRange, range),
    answers,
    overlap,
    setOverlap,
    overlapDirty: overlap !== (task.outline_overlap ?? 60),
    blindFirst,
    setBlindFirst,
    blindFirstDirty: blindFirst !== (task.blind_first ?? false),
  };
}

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[120px_1fr] gap-3 text-body-sm">
      <span className="text-fg-dim">{label}</span>
      <span className="text-fg">{children}</span>
    </div>
  );
}

export function RulesTab({
  task,
  rules,
  resetting,
}: {
  task: ReviewTaskDetail;
  rules: Rules;
  resetting: boolean;
}) {
  const { t } = useLingui();
  if (task.kind === "annotate") {
    return (
      <Zone title={t`How it runs`}>
        <BlindFirstSwitch checked={rules.blindFirst} onCheckedChange={rules.setBlindFirst} />
        {resetting ? (
          <Hint>
            <Trans>The task type is changing, so this setting resets when you save.</Trans>
          </Hint>
        ) : null}
      </Zone>
    );
  }
  const locked = resetting || rules.signedOff;
  return (
    <>
      <Zone title={t`Decision style`} sub={t`Pinned when the task was sent.`}>
        <Fact label={t`Style`}>{styleNameFor(rules.kind, rules.source === "drawn")}</Fact>
        {rules.question ? <Fact label={t`Question`}>{rules.question}</Fact> : null}
        <Hint>
          <Trans>The style cannot change once a decision exists.</Trans>
        </Hint>
      </Zone>
      <Zone
        title={t`Counts as`}
        sub={t`How each answer counts toward agree, not sure and disagree in the evaluation.`}
      >
        <CountsAsLine
          decisionStyle={rules.kind}
          agreeFrom={rules.range.agreeFrom}
          disagreeTo={rules.range.disagreeTo}
          split={splitOf(rules.answers, rules.range)}
          source={rules.source}
          {...(rules.editable && !resetting ? { onRangeChange: rules.setRange } : {})}
        />
        {rules.signedOff ? (
          <Hint>
            <Trans>This task is signed off, so the mapping is locked.</Trans>
          </Hint>
        ) : null}
        {!rules.signedOff && rules.kind !== "certainty" ? (
          <Hint>
            <Trans>
              This style counts each answer by its own rule, so there is nothing to map.
            </Trans>
          </Hint>
        ) : null}
      </Zone>
      <Zone
        title={t`Outline overlap`}
        sub={
          rules.source === "drawn"
            ? t`Two outlines of one object differ below this share of overlap. A redraw is compared with the drawn outline when the other reviewer kept it.`
            : t`Two outlines of one object differ below this share of overlap. A redraw is compared with the AI outline when the other reviewer kept it.`
        }
      >
        <div className="flex items-center gap-3">
          <NumberStepper
            label={t`Outline overlap`}
            value={rules.overlap}
            min={1}
            max={99}
            step={5}
            disabled={locked}
            onValueChange={(next) => rules.setOverlap(next ?? task.outline_overlap ?? 60)}
          />
          <span className="text-body-sm text-fg-dim">%</span>
        </div>
        {rules.signedOff ? (
          <Hint>
            <Trans>This task is signed off, so the overlap is locked.</Trans>
          </Hint>
        ) : null}
      </Zone>
      {resetting ? (
        <Hint>
          <Trans>The task type is changing, so these rules reset when you save.</Trans>
        </Hint>
      ) : null}
    </>
  );
}
