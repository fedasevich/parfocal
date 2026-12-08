import { useLingui } from "@lingui/react/macro";
import { Button } from "@parfocal/ui/components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@parfocal/ui/components/dropdown-menu";
import { Icon } from "@parfocal/ui/components/icon";
import { moveTitle } from "./slide-move-model.ts";

export function SlideRowMenu({
  slideTitle,
  filed,
  onEdit,
  onMove,
  onMoveToProject,
  onDelete,
}: {
  slideTitle: string;
  filed: boolean;
  onEdit: (() => void) | undefined;
  onMove: (() => void) | undefined;
  onMoveToProject: (() => void) | undefined;
  onDelete: (() => void) | undefined;
}) {
  const { t } = useLingui();
  if (
    onEdit === undefined &&
    onMove === undefined &&
    onMoveToProject === undefined &&
    onDelete === undefined
  )
    return null;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            size="icon-sm"
            variant="ghost"
            className="shrink-0"
            aria-label={t`More actions for slide ${slideTitle}`}
            title={t`More`}
            data-testid="slide-row-menu"
            onClick={(event) => event.stopPropagation()}
          >
            <Icon name="more" />
          </Button>
        }
      />
      <DropdownMenuContent align="end" className="w-52">
        {onEdit ? (
          <DropdownMenuItem
            onClick={(event) => {
              event.stopPropagation();
              onEdit();
            }}
          >
            <Icon name="pen" />
            {t`Edit`}
          </DropdownMenuItem>
        ) : null}
        {onMove ? (
          <DropdownMenuItem
            onClick={(event) => {
              event.stopPropagation();
              onMove();
            }}
          >
            <Icon name="folder" />
            {moveTitle(filed)}
          </DropdownMenuItem>
        ) : null}
        {onMoveToProject ? (
          <DropdownMenuItem
            onClick={(event) => {
              event.stopPropagation();
              onMoveToProject();
            }}
          >
            <Icon name="folder" />
            {t`Move to project`}
          </DropdownMenuItem>
        ) : null}
        {onDelete ? (
          <DropdownMenuItem
            onClick={(event) => {
              event.stopPropagation();
              onDelete();
            }}
          >
            <Icon name="close" />
            {t`Delete slide`}
          </DropdownMenuItem>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
