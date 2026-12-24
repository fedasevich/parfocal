import { Trans, useLingui } from "@lingui/react/macro";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@parfocal/ui/components/dropdown-menu";
import { Icon } from "@parfocal/ui/components/icon";
import { IconButton } from "@parfocal/ui/components/icon-button";

export function FolderRowMenu({
  folderName,
  canMoveUp,
  canMoveDown,
  startsCollapsed,
  onUpload,
  onEditSlides,
  onMoveUp,
  onMoveDown,
  onStartsCollapsedChange,
  onRename,
  onDelete,
}: {
  folderName: string;
  canMoveUp: boolean;
  canMoveDown: boolean;
  startsCollapsed: boolean;
  onUpload: () => void;
  onEditSlides: () => void;
  onMoveUp: () => void;
  onMoveDown: () => void;
  onStartsCollapsedChange: (collapsed: boolean) => void;
  onRename: () => void;
  onDelete: () => void;
}) {
  const { t } = useLingui();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <IconButton
            icon="more"
            label={t`More actions for folder ${folderName}`}
            size="xs"
            title={t`More`}
            data-testid="folder-row-menu"
            onClick={(event) => event.stopPropagation()}
          />
        }
      />
      <DropdownMenuContent align="end" className="w-48">
        <DropdownMenuItem
          onClick={(event) => {
            event.stopPropagation();
            onUpload();
          }}
        >
          <Icon name="upload" />
          <Trans>Upload slides</Trans>
        </DropdownMenuItem>
        <DropdownMenuItem
          onClick={(event) => {
            event.stopPropagation();
            onEditSlides();
          }}
        >
          <Icon name="slides" />
          <Trans>Edit slides</Trans>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          disabled={!canMoveUp}
          onClick={(event) => {
            event.stopPropagation();
            onMoveUp();
          }}
        >
          <Icon name="down" className="rotate-180" />
          <Trans>Move up</Trans>
        </DropdownMenuItem>
        <DropdownMenuItem
          disabled={!canMoveDown}
          onClick={(event) => {
            event.stopPropagation();
            onMoveDown();
          }}
        >
          <Icon name="down" />
          <Trans>Move down</Trans>
        </DropdownMenuItem>
        <DropdownMenuCheckboxItem
          checked={startsCollapsed}
          inset
          closeOnClick
          onClick={(event) => event.stopPropagation()}
          onCheckedChange={(checked) => onStartsCollapsedChange(Boolean(checked))}
        >
          <Trans>Start collapsed</Trans>
        </DropdownMenuCheckboxItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          onClick={(event) => {
            event.stopPropagation();
            onRename();
          }}
        >
          <Icon name="pen" />
          <Trans>Rename</Trans>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          variant="destructive"
          onClick={(event) => {
            event.stopPropagation();
            onDelete();
          }}
        >
          <Icon name="minus-circle" />
          <Trans>Delete</Trans>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
