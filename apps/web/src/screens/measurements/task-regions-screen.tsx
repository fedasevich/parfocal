import { Trans, useLingui } from "@lingui/react/macro";
import {
  getDownloadTaskRegionMeasurementsUrl,
  useGetReviewTask,
  useGetTaskRegionMeasurements,
} from "@parfocal/api-client";
import { Breadcrumbs } from "@parfocal/ui/components/flow-page";
import { PageTitle } from "@parfocal/ui/components/page-header";
import { TableCard } from "@parfocal/ui/components/table-card";
import { Link } from "@tanstack/react-router";
import { destinations } from "../../shell/destinations.ts";
import { useRouterLink } from "../../shell/router-link.tsx";
import { SidebarToggle } from "../../shell/sidebar-toggle.tsx";
import { slideLink } from "../../shell/slide-link.ts";
import { failedToLoad, LoadFailed } from "../load-failed.tsx";
import { okData } from "../placeholder.tsx";
import { DownloadRegions } from "./download-regions.tsx";
import { regionLabel } from "./region-rows.ts";
import { RegionTable, RegionTableSkeleton } from "./region-table.tsx";

const linked =
  "rounded-sm font-medium text-fg underline decoration-dotted underline-offset-2 hover:decoration-solid focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-solid";

export function TaskRegionsScreen({ taskId }: { taskId: string }) {
  const { t } = useLingui();
  const renderLink = useRouterLink();
  const detail = useGetReviewTask(taskId);
  const task = okData(detail.data);
  const query = useGetTaskRegionMeasurements(taskId);
  const found = okData(query.data);
  const projectId = task?.project_id ?? "";
  return (
    <main className="flex h-full min-h-110 flex-col gap-(--density-flow-gap) overflow-hidden px-7 pt-4 pb-5 max-md:px-3.5">
      <header className="grid gap-2">
        <Breadcrumbs
          start={<SidebarToggle />}
          renderLink={renderLink}
          items={[
            { label: t`Review tasks`, href: `${destinations.project(projectId)}?tab=tasks` },
            { label: t`Evaluation report`, href: destinations.evaluation(taskId) },
            { label: t`Measurements per region` },
          ]}
        />
        <PageTitle>
          <Trans>Measurements per region</Trans>
        </PageTitle>
      </header>
      {failedToLoad(query) || failedToLoad(detail) ? (
        <LoadFailed
          title={<Trans>The measurements could not load</Trans>}
          queries={[query, detail]}
        />
      ) : (
        <TableCard
          fill
          className="flex-initial"
          title={task?.name ?? ""}
          end={<DownloadRegions url={getDownloadTaskRegionMeasurementsUrl(taskId)} />}
        >
          {found && task ? (
            <RegionTable
              found={found}
              sticky
              renderSlide={(slide) => (
                <Link
                  {...slideLink({ projectId, slideId: slide.slide_id, taskId })}
                  className={linked}
                  data-phi=""
                >
                  {slide.slide_label}
                </Link>
              )}
              renderRegion={(slide, row) => (
                <Link
                  {...slideLink({ projectId, slideId: slide.slide_id, taskId, object: row.object })}
                  className={linked}
                >
                  {regionLabel(row)}
                </Link>
              )}
            />
          ) : (
            <RegionTableSkeleton />
          )}
        </TableCard>
      )}
    </main>
  );
}
