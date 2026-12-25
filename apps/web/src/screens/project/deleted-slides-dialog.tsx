import { Trans, useLingui } from "@lingui/react/macro";
import { restoreSlides, useListDeletedSlides } from "@parfocal/api-client";
import { Button } from "@parfocal/ui/components/button";
import { Icon } from "@parfocal/ui/components/icon";
import { SmallModal } from "@parfocal/ui/components/small-modal";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useFormat } from "../../format.ts";
import { failedToLoad, LoadFailed } from "../load-failed.tsx";
import { okData } from "../placeholder.tsx";
import { reasonOf } from "./slide-delete-model.ts";
import type { SlideToast } from "./slide-move-action.ts";

export function DeletedSlidesDialog({
  projectId,
  toast,
  onClose,
}: {
  projectId: string;
  toast: SlideToast;
  onClose: () => void;
}) {
  const { t } = useLingui();
  const format = useFormat();
  const queryClient = useQueryClient();
  const query = useListDeletedSlides(projectId);
  const deleted = okData(query.data) ?? [];
  const [busy, setBusy] = useState<string | undefined>();
  const [failure, setFailure] = useState<string | undefined>();

  const restore = async (id: string, label: string) => {
    setBusy(id);
    setFailure(undefined);
    try {
      await restoreSlides(projectId, { slide_ids: [id] });
      await queryClient.invalidateQueries();
      toast(t`Restored ${label}.`);
    } catch (error) {
      setFailure(reasonOf(error));
    } finally {
      setBusy(undefined);
    }
  };

  return (
    <SmallModal
      open
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      title={t`Deleted slides`}
      subtitle={t`A deleted slide is kept for 30 days. Restoring it puts it back in its folder.`}
      width={560}
      error={failure}
      primaryLabel={t`Close`}
      showCancel={false}
      onPrimary={onClose}
    >
      {failedToLoad(query) ? (
        <LoadFailed title={<Trans>Deleted slides could not load</Trans>} queries={[query]} />
      ) : deleted.length === 0 ? (
        <p className="m-0 text-body-sm text-fg-dim">
          <Trans>No deleted slides.</Trans>
        </p>
      ) : (
        <ul aria-label={t`Deleted slides`} className="m-0 grid list-none gap-2 p-0">
          {deleted.map((slide) => (
            <li
              key={slide.id}
              data-testid="deleted-slide-row"
              className="flex items-center gap-3 text-body-sm"
            >
              <span className="grid min-w-0 flex-1">
                <b className="truncate font-semibold text-fg">
                  {slide.label} · {slide.stain}
                </b>
                <small className="text-caption text-fg-dim">
                  {slide.folder_name === null
                    ? t`Deleted ${format.dateShort(new Date(slide.deleted_at))}`
                    : t`Folder ${slide.folder_name}. Deleted ${format.dateShort(new Date(slide.deleted_at))}`}
                </small>
              </span>
              <Button
                size="sm"
                busy={busy === slide.id}
                disabled={busy !== undefined}
                aria-label={t`Restore ${slide.label}`}
                onClick={() => void restore(slide.id, slide.label)}
              >
                <Trans>Restore</Trans>
              </Button>
            </li>
          ))}
        </ul>
      )}
    </SmallModal>
  );
}

export function DeletedSlidesButton({
  projectId,
  onOpen,
}: {
  projectId: string;
  onOpen: () => void;
}) {
  const query = useListDeletedSlides(projectId);
  const deleted = okData(query.data) ?? [];
  if (deleted.length === 0 && !failedToLoad(query)) return null;
  return (
    <Button size="sm" variant="ghost" onClick={onOpen}>
      <Icon name="undo" />
      <Trans>Deleted slides</Trans>{" "}
      {failedToLoad(query) ? null : <span className="font-mono">{deleted.length}</span>}
    </Button>
  );
}
