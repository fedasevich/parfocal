import { type ReviewObject, useGetMyTrackRecord, useGetResultSetTyper } from "@parfocal/api-client";
import { ModelWarningsBlock } from "@parfocal/ui/components/model-warnings";
import { okData } from "../screens/placeholder.tsx";
import { CalibrationBlock, TrackRecordBlock } from "../screens/viewer/ai-record-blocks.tsx";
import { calibrationLines, trackRecordLines } from "../screens/viewer/ai-record-lines.ts";
import { viewerModelWarnings } from "../screens/viewer/viewer-model-warnings.ts";
import { useResolvedSettings } from "../shell/resolved-settings.ts";

const useTyper = (resultSetId: string) =>
  okData(useGetResultSetTyper(resultSetId).data) ?? undefined;

export function StageModelWarnings({
  resultSetId,
  objects,
}: {
  resultSetId: string;
  objects: readonly ReviewObject[];
}) {
  const typer = useTyper(resultSetId);
  const settings = useResolvedSettings();
  if (settings === undefined) return null;
  return (
    <ModelWarningsBlock
      warnings={viewerModelWarnings(typer, objects, settings.model_warnings ?? true)}
    />
  );
}

export function StageAiRecord({ resultSetId }: { resultSetId: string }) {
  const typer = useTyper(resultSetId);
  const record = okData(useGetMyTrackRecord().data);
  const settings = useResolvedSettings();
  if (settings === undefined) return null;
  return (
    <>
      <TrackRecordBlock
        enabled={settings.inspector_track_record ?? true}
        lines={trackRecordLines(record, typer?.name ?? "")}
      />
      <CalibrationBlock
        enabled={settings.inspector_calibration ?? true}
        lines={calibrationLines(typer)}
      />
    </>
  );
}
