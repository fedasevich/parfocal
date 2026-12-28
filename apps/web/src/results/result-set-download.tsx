import { Trans, useLingui } from "@lingui/react/macro";
import {
  getDownloadResultSetUrl,
  type ResultSet,
  ResultSetDownloadFormat,
} from "@parfocal/api-client";
import { Button } from "@parfocal/ui/components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@parfocal/ui/components/dropdown-menu";
import { Icon } from "@parfocal/ui/components/icon";
import { useState } from "react";
import { saveResponse } from "../annotations/slide-export.ts";
import { showUndoToast } from "../shell/undo-toasts.tsx";
import { useSetHasHeatmap } from "./stored-heatmap.ts";

type DownloadFormat = (typeof ResultSetDownloadFormat)[keyof typeof ResultSetDownloadFormat];

type DownloadChoice = {
  readonly format: DownloadFormat;
  readonly label: string;
  readonly line: string;
};

type DownloadOutcome = { state: "saved"; name: string } | { state: "refused"; status: number };

export async function downloadResultSet(
  setId: string,
  format: DownloadFormat,
): Promise<DownloadOutcome> {
  const response = await fetch(getDownloadResultSetUrl(setId, { format }), {
    credentials: "same-origin",
  });
  if (!response.ok) return { state: "refused", status: response.status };
  return { state: "saved", name: await saveResponse(response, `result-set.${format}`) };
}

function useChoices(set: ResultSet, asked: boolean): DownloadChoice[] {
  const { t } = useLingui();
  const heatmap = useSetHasHeatmap(set, asked);
  const objects = (set.cell_count ?? 0) + set.region_count + set.zone_count;
  const shapes: DownloadChoice[] = [
    {
      format: ResultSetDownloadFormat.geojson,
      label: t`GeoJSON`,
      line: t`Cell and region outlines with class, colour and confidence, which QuPath opens`,
    },
    {
      format: ResultSetDownloadFormat.csv,
      label: t`CSV`,
      line: t`One row per object with its centre in slide pixels, class and confidence`,
    },
  ];
  const image: DownloadChoice = {
    format: ResultSetDownloadFormat.png,
    label: t`Heatmap PNG`,
    line: t`The heatmap as a grey image, with its scale in slide pixels written inside`,
  };
  return [...(objects > 0 ? shapes : []), ...(heatmap ? [image] : [])];
}

export function ResultSetDownloadMenu({
  set,
  compact = false,
}: {
  set: ResultSet;
  compact?: boolean;
}) {
  const { t } = useLingui();
  const [opened, setOpened] = useState(false);
  const choices = useChoices(set, opened);
  const save = async (format: DownloadFormat) => {
    const outcome = await downloadResultSet(set.id, format);
    if (outcome.state === "saved") {
      showUndoToast({ message: t`Saved ${outcome.name}` });
      return;
    }
    showUndoToast({
      message:
        outcome.status === 404 && format === ResultSetDownloadFormat.png
          ? t`${set.name} has no heatmap`
          : t`The download could not be made`,
    });
  };
  if (set.status !== "ready" || choices.length === 0) return null;
  return (
    <DropdownMenu onOpenChange={(open) => open && setOpened(true)}>
      <DropdownMenuTrigger
        render={
          <Button
            size="sm"
            variant="ghost"
            data-testid="result-set-download"
            aria-label={t`Download ${set.name}`}
          />
        }
      >
        <Icon name="download" />
        {compact ? null : <Trans>Download</Trans>}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-80">
        {choices.map((choice) => (
          <DropdownMenuItem
            key={choice.format}
            data-testid={`result-set-download-${choice.format}`}
            className="items-start gap-2.5"
            onClick={() => void save(choice.format)}
          >
            <Icon name="download" className="mt-0.5" />
            <span className="grid">
              <span>{choice.label}</span>
              <small className="text-caption text-fg-dim">{choice.line}</small>
            </span>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
