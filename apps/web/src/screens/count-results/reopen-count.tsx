import { Trans, useLingui } from "@lingui/react/macro";
import { useReopenTaskCount } from "@parfocal/api-client";
import { TextLink } from "@parfocal/ui/components/text-link";
import { useQueryClient } from "@tanstack/react-query";
import { showUndoToast } from "../../shell/undo-toasts.tsx";

export function ReopenCount({
  taskId,
  slideId,
  person,
}: {
  taskId: string;
  slideId: string;
  person?: { id: string; name: string };
}) {
  const { t } = useLingui();
  const queryClient = useQueryClient();
  const reopen = useReopenTaskCount();
  const run = () => {
    if (reopen.isPending) return;
    reopen.mutate(
      { taskId, slideId, ...(person ? { params: { user_id: person.id } } : {}) },
      {
        onSuccess: () => {
          void queryClient.invalidateQueries({
            predicate: (query) =>
              String(query.queryKey[0]).startsWith(`/api/review-tasks/${taskId}`),
          });
          showUndoToast({
            message: person
              ? t`${person.name} can change the count again. The numbers are hidden until it is submitted.`
              : t`The count can be changed again`,
          });
        },
        onError: () => showUndoToast({ message: t`The count could not be reopened. Try again.` }),
      },
    );
  };
  return (
    <TextLink
      onClick={run}
      aria-label={person ? t`Reopen the count of ${person.name}` : t`Reopen this count`}
    >
      {reopen.isPending ? <Trans>Reopening</Trans> : <Trans>Reopen</Trans>}
    </TextLink>
  );
}
