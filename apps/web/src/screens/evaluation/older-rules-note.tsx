import { Trans } from "@lingui/react/macro";
import { TextLink } from "@parfocal/ui/components/text-link";
import { useNavigate } from "@tanstack/react-router";
import { useCanStartTask } from "../../viewer/start-task-with-slide.tsx";

export function OlderRulesNote({
  taskId,
  projectId,
  version,
  rules,
  newest,
}: {
  taskId: string;
  projectId: string;
  version: number;
  rules: number;
  newest: number;
}) {
  const navigate = useNavigate();
  const mayManage = useCanStartTask(projectId, false);
  if (!mayManage || rules >= newest) return null;
  const next = version + 1;
  return (
    <p data-testid="older-rules" className="m-0 text-body-sm text-fg-dim">
      <Trans>
        These signed numbers follow counting rules {rules}, and the rules are now {newest}. To count
        them again,{" "}
        <TextLink
          onClick={() => void navigate({ to: "/tasks/$taskId/sign-off", params: { taskId } })}
        >
          start Evaluation v{next}
        </TextLink>{" "}
        and sign it. Version {version} stays as it is.
      </Trans>
    </p>
  );
}
