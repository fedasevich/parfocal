import { Trans, useLingui } from "@lingui/react/macro";
import type { ReviewTaskDetail, TaskStates } from "@parfocal/api-client";
import { ChoiceCards, PresetPicker } from "@parfocal/ui/components/annotate-task";
import { Hint, Zone } from "@parfocal/ui/components/zone";
import { type AnnotatePresetKey, type DecisionKindKey, decisionKindsFor } from "./model.ts";
import { RadioRows, Warn } from "./parts.tsx";

const styleKeys: Record<string, DecisionKindKey> = {
  certainty: "certainty5",
  agree: "agree",
  "yes-no": "yesno",
  blind: "blind",
};

export const styleKeyOf = (style: string | undefined): DecisionKindKey =>
  styleKeys[style ?? "certainty"] ?? "certainty5";

export type TypeLock = "signed" | "decided" | "submitted";

export function typeLockOf(
  task: ReviewTaskDetail,
  states: TaskStates | undefined,
): TypeLock | null {
  if (states?.signed_off_at != null) return "signed";
  if (task.slides.some((slide) => (slide.decision_count ?? 0) > 0)) return "decided";
  const submitted = states?.slides.some((slide) =>
    slide.reviewers.some((reviewer) => reviewer.submitted_at !== null),
  );
  return submitted ? "submitted" : null;
}

export function TypeTab({
  task,
  lock,
  kind,
  setKind,
  preset,
  setPreset,
  style,
  setStyle,
}: {
  task: ReviewTaskDetail;
  lock: TypeLock | null;
  kind: ReviewTaskDetail["kind"];
  setKind: (kind: ReviewTaskDetail["kind"]) => void;
  preset: AnnotatePresetKey;
  setPreset: (preset: AnnotatePresetKey) => void;
  style: DecisionKindKey;
  setStyle: (style: DecisionKindKey) => void;
}) {
  const { t } = useLingui();
  const lacksResult = task.slides.some((slide) => slide.result_set_id === null);
  const reviewBlocked = task.kind === "annotate" && lacksResult;
  const changing = kind !== task.kind;
  const lockText =
    lock === "signed"
      ? t`This task is signed off, so its type is fixed.`
      : lock === "decided"
        ? t`Reviewers already made decisions, so the type is fixed.`
        : t`A reviewer already submitted a slide, so the type is fixed.`;
  return (
    <>
      <Zone
        title={t`Task type`}
        sub={t`The type can change only before any work starts on the task.`}
      >
        <ChoiceCards
          legend={t`What the experts do`}
          value={kind}
          onValueChange={(next) => setKind(next as ReviewTaskDetail["kind"])}
          choices={[
            {
              value: "review",
              title: t`Review AI results`,
              text: reviewBlocked
                ? t`Every slide needs an AI result set or drawn source first.`
                : t`Reviewers decide whether each AI result is right, and can redraw an outline that is wrong.`,
              disabled: lock !== null || reviewBlocked,
            },
            {
              value: "annotate",
              title: t`Annotate`,
              text: t`Experts draw cells and fix what the AI found. The output is training data.`,
              disabled: lock !== null,
            },
          ]}
        />
        {lock !== null ? (
          <div data-testid="type-locked">
            <Hint>{lockText}</Hint>
          </div>
        ) : null}
      </Zone>
      {changing ? (
        <>
          {kind === "annotate" ? (
            <Zone
              title={t`Starting point`}
              sub={t`A suggestion only. It fills in how the experts check the AI.`}
            >
              <PresetPicker value={preset} onValueChange={setPreset} />
            </Zone>
          ) : null}
          <Zone
            title={t`Decision style`}
            sub={t`What reviewers answer for each object. Every answer keeps its raw value.`}
          >
            <RadioRows
              label={t`Decision style`}
              value={style}
              onChange={(next) => setStyle(next as DecisionKindKey)}
              options={decisionKindsFor(false).map((item) => ({
                value: item.key,
                title: item.name,
                sub: item.detail,
              }))}
            />
          </Zone>
          <Warn>
            <Trans>
              Saving resets the rules tied to the type: Counts as, outline overlap, blind first, the
              check options and the scope.
            </Trans>
          </Warn>
        </>
      ) : null}
    </>
  );
}
