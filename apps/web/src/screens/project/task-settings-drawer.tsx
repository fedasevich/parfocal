import { Trans, useLingui } from "@lingui/react/macro";
import {
  ApiError,
  getGetDisagreementQueueQueryKey,
  getGetReviewTaskQueryKey,
  getGetSignOffSummaryQueryKey,
  getGetTaskEvaluationQueryKey,
  getListReviewTasksQueryKey,
  type ReviewTask,
  useChangeReviewTask,
  useGetReviewTask,
  useGetReviewTaskStates,
  useGetTaskEvaluation,
} from "@parfocal/api-client";
import { BlindFirstSwitch } from "@parfocal/ui/components/annotate-task";
import { Button } from "@parfocal/ui/components/button";
import { CountsAsLine } from "@parfocal/ui/components/counts-as";
import { DrawerPanel } from "@parfocal/ui/components/drawer-panel";
import { NumberStepper } from "@parfocal/ui/components/number-stepper";
import { SmallModal } from "@parfocal/ui/components/small-modal";
import { Hint, Zone } from "@parfocal/ui/components/zone";
import { countsAsRule } from "@parfocal/ui/lib/counts-as-rule";
import { useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { type ReactNode, useState } from "react";
import { styleNameFor } from "../evaluation/numbers.ts";
import { okData } from "../placeholder.tsx";
import { decisionSettings, toReviewStyle } from "../review/decision-mapping.ts";
import { type Range, recountOf, recountText, sameRange, splitOf } from "./task-settings-model.ts";

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[120px_1fr] gap-3 text-body-sm">
      <span className="text-fg-dim">{label}</span>
      <span className="text-fg">{children}</span>
    </div>
  );
}

export function TaskSettingsDrawer({
  task,
  onClose,
  toast,
}: {
  task: ReviewTask;
  onClose: () => void;
  toast: (message: ReactNode) => void;
}) {
  const { t } = useLingui();

  const queryClient = useQueryClient();
  const detail = okData(useGetReviewTask(task.id).data) ?? task;
  const signedOff = okData(useGetReviewTaskStates(task.id).data)?.signed_off_at != null;
  const evaluation = okData(useGetTaskEvaluation(task.id).data);
  const source = evaluation?.ai_result === false ? "drawn" : "ai";
  const change = useChangeReviewTask();
  const stored = toReviewStyle(detail.decision);
  const storedRange: Range = { agreeFrom: stored.agreeFrom, disagreeTo: stored.disagreeTo };
  const [picked, setPicked] = useState<Range | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const range = picked ?? storedRange;
  const editable = stored.kind === "certainty" && !signedOff;
  const dirty = !sameRange(range, storedRange);
  const answers = evaluation?.decisions.answers ?? {};
  const recount = recountOf(answers, storedRange, range);

  const annotate = detail.kind === "annotate";
  const storedOverlap = detail.outline_overlap ?? 60;
  const [pickedOverlap, setPickedOverlap] = useState<number | null>(null);
  const overlap = pickedOverlap ?? storedOverlap;
  const overlapDirty = overlap !== storedOverlap;

  const saveOverlap = () => {
    setFailure(null);
    change.mutate(
      { taskId: task.id, data: { outline_overlap: overlap } },
      {
        onSuccess: () => {
          setPickedOverlap(null);
          void Promise.all([
            queryClient.invalidateQueries({ queryKey: getGetReviewTaskQueryKey(task.id) }),
            queryClient.invalidateQueries({
              queryKey: getListReviewTasksQueryKey(task.project_id),
            }),
            queryClient.invalidateQueries({ queryKey: getGetDisagreementQueueQueryKey(task.id) }),
            queryClient.invalidateQueries({ queryKey: getGetSignOffSummaryQueryKey(task.id) }),
          ]);
          toast(t`Outlines now differ below ${overlap}% overlap on ${task.code}.`);
        },
        onError: (error) =>
          setFailure(
            error instanceof ApiError && error.kind === "conflict"
              ? t`The overlap cannot change after sign-off.`
              : t`The change was not saved. Try again.`,
          ),
      },
    );
  };

  const switchBlindFirst = (blindFirst: boolean) => {
    setFailure(null);
    change.mutate(
      { taskId: task.id, data: { blind_first: blindFirst } },
      {
        onSuccess: () => {
          void Promise.all([
            queryClient.invalidateQueries({ queryKey: getGetReviewTaskQueryKey(task.id) }),
            queryClient.invalidateQueries({
              queryKey: getListReviewTasksQueryKey(task.project_id),
            }),
          ]);
          toast(
            blindFirst
              ? t`Blind first is on for ${task.code}. Objects already shown stay shown.`
              : t`Blind first is off for ${task.code}. Every expert's objects are shown.`,
          );
        },
        onError: () => setFailure(t`The change was not saved. Try again.`),
      },
    );
  };

  const save = () => {
    setFailure(null);
    change.mutate(
      {
        taskId: task.id,
        data: { decision: decisionSettings(stored.kind, range, stored.question) },
      },
      {
        onSuccess: () => {
          setConfirming(false);
          void Promise.all([
            queryClient.invalidateQueries({ queryKey: getGetReviewTaskQueryKey(task.id) }),
            queryClient.invalidateQueries({ queryKey: getGetTaskEvaluationQueryKey(task.id) }),
            queryClient.invalidateQueries({
              queryKey: getListReviewTasksQueryKey(task.project_id),
            }),
          ]);
          toast(
            <>
              <Trans>Counts as changed on {task.code}</Trans>. {recountText(recount)}{" "}
              <Link
                to="/tasks/$taskId/evaluation"
                params={{ taskId: task.id }}
                className="font-semibold text-accent underline"
              >
                <Trans>See the Methods block</Trans>
              </Link>
            </>,
          );
          onClose();
        },
        onError: (error) =>
          setFailure(
            error instanceof ApiError && error.kind === "conflict"
              ? t`Counts as cannot change after sign-off.`
              : t`The change was not saved. Check the mapping and try again.`,
          ),
      },
    );
  };

  return (
    <DrawerPanel
      scrim
      label={t`Settings for ${task.code}`}
      title={t`Task settings`}
      hint={<span className="font-mono">{task.code}</span>}
      width={560}
      testId="task-settings"
      onClose={onClose}
      footer={
        annotate ? (
          <>
            <Hint>{failure ?? t`Each switch is written to the audit log.`}</Hint>
            <span className="flex-1" />
            <Button onClick={onClose}>
              <Trans>Close</Trans>
            </Button>
          </>
        ) : (
          <>
            <Hint>
              {editable
                ? t`Reviewers' raw answers never change.`
                : signedOff
                  ? t`Counts as is locked at sign-off.`
                  : t`Counts as is fixed by the style.`}
            </Hint>
            <span className="flex-1" />
            <Button onClick={onClose}>
              <Trans>Close</Trans>
            </Button>
            <Button
              variant="primary"
              disabled={!editable || !dirty}
              onClick={() => setConfirming(true)}
            >
              <Trans>Save Counts as</Trans>
            </Button>
          </>
        )
      }
    >
      {annotate ? (
        <Zone title={t`How it runs`} sub={t`You can change this at any time.`}>
          <BlindFirstSwitch
            checked={detail.blind_first ?? false}
            onCheckedChange={switchBlindFirst}
          />
        </Zone>
      ) : (
        <>
          <Zone title={task.name} sub={t`Pinned when the task was sent.`}>
            <Fact label={t`Decision style`}>{styleNameFor(stored.kind, source === "drawn")}</Fact>
            {stored.question ? <Fact label={t`Question`}>{stored.question}</Fact> : null}
            <Hint>
              <Trans>The style cannot change once a decision exists.</Trans>
            </Hint>
          </Zone>
          <Zone
            title={t`Counts as`}
            sub={t`How each answer counts toward agree, not sure and disagree in the evaluation.`}
          >
            <CountsAsLine
              decisionStyle={stored.kind}
              agreeFrom={range.agreeFrom}
              disagreeTo={range.disagreeTo}
              split={splitOf(answers, range)}
              source={source}
              {...(editable ? { onRangeChange: setPicked } : {})}
            />
            {signedOff ? (
              <Hint>
                <Trans>This task is signed off, so the mapping is locked.</Trans>
              </Hint>
            ) : null}
            {!signedOff && !editable ? (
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
              source === "drawn"
                ? t`Two outlines of one object differ below this share of overlap. A redraw is compared with the drawn outline when the other reviewer kept it.`
                : t`Two outlines of one object differ below this share of overlap. A redraw is compared with the AI outline when the other reviewer kept it.`
            }
          >
            <div className="flex items-center gap-3">
              <NumberStepper
                label={t`Outline overlap`}
                value={overlap}
                min={1}
                max={99}
                step={5}
                disabled={signedOff}
                onValueChange={(next) => setPickedOverlap(next ?? storedOverlap)}
              />
              <span className="text-body-sm text-fg-dim">%</span>
              <Button
                size="sm"
                disabled={signedOff || !overlapDirty}
                busy={change.isPending}
                onClick={saveOverlap}
              >
                <Trans>Save Outline overlap</Trans>
              </Button>
            </div>
            {signedOff ? (
              <Hint>
                <Trans>This task is signed off, so the overlap is locked.</Trans>
              </Hint>
            ) : null}
            {failure ? <Hint>{failure}</Hint> : null}
          </Zone>
        </>
      )}
      <SmallModal
        open={confirming}
        onOpenChange={(next) => {
          if (!next) {
            setConfirming(false);
            setFailure(null);
          }
        }}
        title={t`Change Counts as on ${task.code}?`}
        subtitle={countsAsRule(stored.kind, range, source)}
        width={480}
        hint={failure ?? t`Written to the audit log and the task's log with your name.`}
        primaryLabel={t`Change Counts as`}
        primaryBusy={change.isPending}
        onPrimary={save}
      >
        <p data-testid="recount" className="m-0 text-body font-semibold text-fg">
          {recountText(recount)}
        </p>
        <p className="m-0 text-body-sm leading-[1.45] text-fg-dim">
          <Trans>
            Every stored decision is counted again from the raw answers. The report's Methods block
            says that Counts as changed, who changed it and when.
          </Trans>
        </p>
      </SmallModal>
    </DrawerPanel>
  );
}
