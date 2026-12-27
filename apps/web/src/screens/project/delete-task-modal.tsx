import { plural as plurals } from "@lingui/core/macro";
import { Trans, useLingui } from "@lingui/react/macro";
import {
  getListReviewTasksQueryKey,
  useDeleteReviewTask,
  useGetReviewTask,
  useGetReviewTaskDeletion,
} from "@parfocal/api-client";
import { SmallModal } from "@parfocal/ui/components/small-modal";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { failedToLoad, LoadFailed } from "../load-failed.tsx";
import { okData } from "../placeholder.tsx";

export type DeletableTask = { id: string; code: string; name: string; projectId: string };

export function DeleteTaskModal({
  task,
  onClose,
  onDeleted,
}: {
  task: DeletableTask;
  onClose: () => void;
  onDeleted: (task: DeletableTask) => void;
}) {
  const { t } = useLingui();
  const queryClient = useQueryClient();
  const removalQuery = useGetReviewTaskDeletion(task.id);
  const removal = okData(removalQuery.data);
  const remove = useDeleteReviewTask();
  const [failure, setFailure] = useState<string | null>(null);
  const decisions = removal?.decisions ?? 0;
  const count = okData(useGetReviewTask(task.id).data)?.kind === "count";
  const confirm = () => {
    setFailure(null);
    remove.mutate(
      { taskId: task.id },
      {
        onSuccess: () => {
          void queryClient.invalidateQueries({
            queryKey: getListReviewTasksQueryKey(task.projectId),
          });
          void queryClient.invalidateQueries({
            predicate: (query) => String(query.queryKey[0]).startsWith("/api/me/"),
          });
          onDeleted(task);
        },
        onError: (error) => setFailure(error instanceof Error ? error.message : error.title),
      },
    );
  };
  return (
    <SmallModal
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={t`Delete ${task.code}?`}
      subtitle={task.name}
      primaryLabel={t`Delete task`}
      primaryBusy={remove.isPending}
      primaryDisabled={removal === undefined}
      onPrimary={confirm}
      hint={failure ?? undefined}
    >
      {failedToLoad(removalQuery) ? (
        <LoadFailed
          title={<Trans>The decisions of this task could not load</Trans>}
          queries={[removalQuery]}
        />
      ) : null}
      <p className="m-0 text-body text-fg">
        {count ? (
          <Trans>The counts made in this task go away with it.</Trans>
        ) : removal === undefined && failedToLoad(removalQuery) ? null : removal === undefined ? (
          <Trans>Counting the decisions of this task.</Trans>
        ) : decisions === 0 ? (
          <Trans>No decisions were given yet, so nothing but the task itself goes away.</Trans>
        ) : (
          t`This removes ${plurals(decisions, { one: "# decision", other: "# decisions" })} given by ${plurals(removal.reviewers, { one: "# reviewer", other: "# reviewers" })} on ${plurals(removal.slides, { one: "# slide", other: "# slides" })} from every list.`
        )}
      </p>
      <p className="m-0 text-body-sm text-fg-dim">
        {count ? (
          <Trans>
            People lose the task from their work. The deletion is written to the audit log.
          </Trans>
        ) : (
          <Trans>
            Reviewers lose the task from their work. The deletion is written to the audit log.
          </Trans>
        )}
      </p>
    </SmallModal>
  );
}
