import { Trans, useLingui } from "@lingui/react/macro";
import {
  getDownloadRegionMeasurementsUrl,
  type RegionMeasurement,
  useGetRegionMeasurements,
  useGetResultSet,
} from "@parfocal/api-client";
import { IconButton } from "@parfocal/ui/components/icon-button";
import { useEffect } from "react";
import { failedToLoad, LoadFailed } from "../screens/load-failed.tsx";
import { DownloadRegions } from "../screens/measurements/download-regions.tsx";
import { RegionTable, RegionTableSkeleton } from "../screens/measurements/region-table.tsx";
import { okData } from "../screens/placeholder.tsx";
import { DockCard } from "./inspector-slots.tsx";

export function StageRegionTable({
  resultSetId,
  selected,
  onPick,
  onPoint,
  onClose,
}: {
  resultSetId: string;
  selected: number | null;
  onPick: (row: RegionMeasurement) => void;
  onPoint: (row: RegionMeasurement | null) => void;
  onClose: () => void;
}) {
  const { t } = useLingui();
  const query = useGetRegionMeasurements(resultSetId);
  const found = okData(query.data);
  const measured = okData(useGetResultSet(resultSetId).data);
  useEffect(() => () => onPoint(null), [onPoint]);
  useEffect(() => {
    if (selected === null) return;
    document
      .querySelector(`[data-testid="stage-region-table"] [data-region="${selected}"]`)
      ?.scrollIntoView({ block: "nearest" });
  }, [selected]);
  return (
    <DockCard section="under-slide" order={2}>
      <section
        data-testid="stage-region-table"
        aria-label={t`Measurements per region`}
        className="flex h-75 min-w-0 shrink-0 flex-col border-t border-line bg-surf-panel"
      >
        <div className="flex flex-wrap items-center gap-2 px-3.5 py-2">
          <b className="min-w-0 flex-1 text-body font-semibold">
            <Trans>Measurements per region</Trans>
            {measured ? (
              <span
                className="ml-2 text-body-sm font-normal text-fg-dim"
                data-testid="measured-set"
              >
                {measured.name}
              </span>
            ) : null}
          </b>
          <DownloadRegions url={getDownloadRegionMeasurementsUrl(resultSetId)} />
          <IconButton icon="close" size="sm" label={t`Close the region table`} onClick={onClose} />
        </div>
        {failedToLoad(query) ? (
          <LoadFailed title={<Trans>The measurements could not load</Trans>} queries={[query]} />
        ) : found ? (
          <RegionTable found={found} sticky selected={selected} onPick={onPick} onPoint={onPoint} />
        ) : (
          <RegionTableSkeleton />
        )}
      </section>
    </DockCard>
  );
}
