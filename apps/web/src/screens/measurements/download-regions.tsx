import { Trans, useLingui } from "@lingui/react/macro";
import { Button } from "@parfocal/ui/components/button";
import { Icon } from "@parfocal/ui/components/icon";
import { IconButton } from "@parfocal/ui/components/icon-button";
import { useState } from "react";
import { saveResponse } from "../../annotations/slide-export.ts";
import { showUndoToast } from "../../shell/undo-toasts.tsx";

export function DownloadRegions({ url, iconLabel }: { url: string; iconLabel?: string }) {
  const { t } = useLingui();
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    try {
      const response = await fetch(url, { credentials: "same-origin" });
      const name = response.ok ? await saveResponse(response, "regions.csv") : null;
      showUndoToast({
        message:
          name === null ? t`The table could not be downloaded. Try again.` : t`Saved ${name}`,
      });
    } catch {
      showUndoToast({ message: t`The table could not be downloaded. Try again.` });
    }
    setBusy(false);
  };
  if (iconLabel !== undefined) {
    return (
      <IconButton
        icon="download"
        size="sm"
        label={iconLabel}
        disabled={busy}
        onClick={() => void save()}
      />
    );
  }
  return (
    <Button size="sm" busy={busy} onClick={() => void save()}>
      <Icon name="download" />
      <Trans>Download the table (CSV)</Trans>
    </Button>
  );
}
