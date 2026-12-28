import { Trans, useLingui } from "@lingui/react/macro";
import { useGetReviewTask } from "@parfocal/api-client";
import { Button } from "@parfocal/ui/components/button";
import { Loader } from "@parfocal/ui/components/loader";
import { useNavigate } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { failedToLoad, LoadFailed } from "../screens/load-failed.tsx";
import { okData } from "../screens/placeholder.tsx";
import { IssuePage } from "./issue-pages.tsx";

export function ReviewTaskOnly({
  taskId,
  what,
  loadsAlong = false,
  children,
}: {
  taskId: string;
  what: "evaluation" | "disagreements" | "dataset" | "sign-off";
  loadsAlong?: boolean;
  children: ReactNode;
}) {
  const { t } = useLingui();
  const navigate = useNavigate();
  const query = useGetReviewTask(taskId);
  const task = okData(query.data);
  if (loadsAlong && task === undefined) return children;
  if (failedToLoad(query)) {
    return (
      <main className="p-8">
        <LoadFailed title={<Trans>The task could not load</Trans>} queries={[query]} />
      </main>
    );
  }
  if (query.isPending) return <Loader label={t`Opening the task`} size="page" />;
  if (task?.kind === "count") {
    const titles = {
      evaluation: t`Counting tasks have no evaluation`,
      disagreements: t`Counting tasks have no disagreements`,
      dataset: t`Counting tasks have no dataset`,
      "sign-off": t`Counting tasks have no sign-off`,
    };
    return (
      <IssuePage
        testId="issue-count-task-has-none"
        icon="warn"
        title={titles[what]}
        happened={t`${task.name} is a counting task. Each slide is finished when its count is submitted.`}
        stillWorks={t`The share of positive cells is in the results. Nothing was changed.`}
        actions={
          <Button
            variant="primary"
            onClick={() =>
              void navigate({ to: "/tasks/$taskId/results", params: { taskId }, replace: true })
            }
          >
            <Trans>See the results</Trans>
          </Button>
        }
      />
    );
  }
  if (task?.kind !== "annotate" || what === "dataset" || what === "sign-off") return children;
  return (
    <IssuePage
      testId="issue-annotate-task-has-none"
      icon="warn"
      title={
        what === "evaluation"
          ? t`Annotate tasks have no evaluation`
          : t`Annotate tasks have no disagreements`
      }
      happened={t`${task.name} is an annotate task, so nothing is compared or scored.`}
      stillWorks={t`You can open the task to annotate its slides. Nothing was changed.`}
      actions={
        <Button
          variant="primary"
          onClick={() =>
            void navigate({ to: "/tasks/$taskId/guided", params: { taskId }, replace: true })
          }
        >
          <Trans>Open the task</Trans>
        </Button>
      }
    />
  );
}
