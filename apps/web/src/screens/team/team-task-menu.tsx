import { Trans, useLingui } from "@lingui/react/macro";
import { useGetReviewTask } from "@parfocal/api-client";
import { Button } from "@parfocal/ui/components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@parfocal/ui/components/dropdown-menu";
import { Icon } from "@parfocal/ui/components/icon";
import { Link, useNavigate } from "@tanstack/react-router";
import { slideLink } from "../../shell/slide-link.ts";
import { okData } from "../placeholder.tsx";

export function TeamTaskMenu({
  taskId,
  projectId,
  code,
  onNudge,
  onReassign,
}: {
  taskId: string;
  projectId: string;
  code: string;
  onNudge: (() => void) | undefined;
  onReassign: (() => void) | undefined;
}) {
  const { t } = useLingui();
  const navigate = useNavigate();
  const detail = okData(useGetReviewTask(taskId).data);
  const first = detail?.slides[0]?.slide_id;
  const review = detail !== undefined && detail.kind !== "annotate";
  const acts = onNudge !== undefined || onReassign !== undefined;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            size="icon-sm"
            aria-label={t`More actions for ${code}`}
            title={t`More`}
            data-testid="team-task-menu"
          >
            <Icon name="more" />
          </Button>
        }
      />
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuGroup>
          {first ? (
            <DropdownMenuItem
              data-testid="task-viewer-links"
              render={<Link {...slideLink({ projectId, slideId: first, taskId })} />}
            >
              <Icon name="eye" />
              <Trans>Slides</Trans>
            </DropdownMenuItem>
          ) : null}
          {review ? (
            <>
              <DropdownMenuItem
                onClick={() =>
                  void navigate({ to: "/tasks/$taskId/evaluation", params: { taskId } })
                }
              >
                <Icon name="board" />
                <Trans>Evaluation</Trans>
              </DropdownMenuItem>
              <DropdownMenuItem
                onClick={() =>
                  void navigate({ to: "/tasks/$taskId/disagreements", params: { taskId } })
                }
              >
                <Icon name="flag" />
                <Trans>Disagreements</Trans>
              </DropdownMenuItem>
            </>
          ) : null}
        </DropdownMenuGroup>
        {acts ? <DropdownMenuSeparator /> : null}
        <DropdownMenuGroup>
          {onNudge ? (
            <DropdownMenuItem onClick={onNudge}>
              <Icon name="bell" />
              <Trans>Nudge</Trans>
            </DropdownMenuItem>
          ) : null}
          {onReassign ? (
            <DropdownMenuItem onClick={onReassign}>
              <Icon name="users" />
              <Trans>Reassign</Trans>
            </DropdownMenuItem>
          ) : null}
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
