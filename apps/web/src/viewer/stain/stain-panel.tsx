import { Trans, useLingui } from "@lingui/react/macro";
import {
  type FinishedCount,
  getDownloadStainTableUrl,
  type ResultSet,
  useGetCellStain,
  useGetStainTable,
  useListFinishedCounts,
} from "@parfocal/api-client";
import { Button } from "@parfocal/ui/components/button";
import { Icon } from "@parfocal/ui/components/icon";
import { Loader } from "@parfocal/ui/components/loader";
import { Hint, Zone } from "@parfocal/ui/components/zone";
import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { DownloadRegions } from "../../screens/measurements/download-regions.tsx";
import { usePeople } from "../../screens/people.ts";
import { okData } from "../../screens/placeholder.tsx";
import { shareText } from "../count/count-model.ts";
import { DockCard } from "../inspector-slots.tsx";
import { useCanStartTask } from "../start-task-with-slide.tsx";
import { OnlyNuclei, RegionShares, ShareHelp } from "./share-parts.tsx";

type Place = { readonly projectId: string; readonly slideId: string };

function Numbers({
  share,
  counted,
  low,
  high,
  open,
}: {
  share: number | null;
  counted: number;
  low: number | null;
  high: number | null;
  open: number;
}) {
  if (share === null)
    return (
      <span className="text-body-sm text-fg-dim">
        <Trans>No cells were counted.</Trans>
      </span>
    );
  return (
    <span className="text-body-sm text-fg-dim">
      <strong className="text-body font-semibold tabular-nums text-fg">{shareText(share)}</strong>{" "}
      <Trans>positive of {counted.toLocaleString("en-GB")} counted cells</Trans>
      {open > 0 && low !== null && high !== null ? (
        <>
          {". "}
          <Trans>
            Between {shareText(low)} and {shareText(high)} with the {open.toLocaleString("en-GB")}{" "}
            undefined cells
          </Trans>
        </>
      ) : null}
    </span>
  );
}

function Finished({ count, place }: { count: FinishedCount; place: Place }) {
  const { t } = useLingui();
  const person = usePeople();
  const navigate = useNavigate();
  const name = person(count.user_id)?.name;
  const whose = count.user_id === null ? t`Counted together` : (name ?? t`One person`);
  const reason = count.not_countable;
  const search = new URLSearchParams({ task: count.task_id, mode: "count" });
  return (
    <li className="grid gap-1" data-testid="finished-count">
      <span className="flex items-center justify-between gap-2">
        <span className="min-w-0 truncate text-body-sm font-medium text-fg" title={count.task_name}>
          {count.task_name}
        </span>
        <Button
          size="sm"
          variant="ghost"
          aria-label={t`Show the cells of ${count.task_name}, ${whose}`}
          onClick={() =>
            void navigate({
              href: `/projects/${place.projectId}/slides/${place.slideId}?${search.toString()}`,
            })
          }
        >
          {t`Show the cells`}
        </Button>
      </span>
      {reason === null ? (
        <Numbers
          share={count.positive_share}
          counted={count.positive + count.negative}
          low={count.share_low}
          high={count.share_high}
          open={count.undefined}
        />
      ) : (
        <span className="text-body-sm text-fg-dim">
          <Trans>Could not be counted. {reason}</Trans>
        </span>
      )}
      <span className="text-body-sm text-fg-dim" data-phi="">
        {whose}
      </span>
    </li>
  );
}

function EarlierCount({ setId }: { setId: string }) {
  const table = okData(useGetStainTable(setId).data);
  if (table === undefined) return null;
  const { whole } = table;
  return (
    <div className="grid gap-2" data-testid="earlier-count">
      <span className="text-body-sm font-medium text-fg">
        <Trans>Counted in the viewer before</Trans>
      </span>
      <Numbers
        share={whole.positive_share}
        counted={whole.positive + whole.negative}
        low={whole.share_low ?? null}
        high={whole.share_high ?? null}
        open={whole.undefined}
      />
      <RegionShares table={table} />
      <div>
        <DownloadRegions url={getDownloadStainTableUrl(setId)} />
      </div>
    </div>
  );
}

function Counts({ setId, place }: { setId: string; place: Place }) {
  const { t } = useLingui();
  const stainQuery = useGetCellStain(setId);
  const finishedQuery = useListFinishedCounts(setId);
  const stain = okData(stainQuery.data);
  const finished = okData(finishedQuery.data) ?? [];
  if (stainQuery.isPending || finishedQuery.isPending)
    return <Loader label={t`Loading the counts`} />;
  if (stainQuery.isError || finishedQuery.isError)
    return (
      <p role="alert" className="m-0 text-body-sm text-fg">
        <Trans>The counts could not be loaded. Reload the page to try again.</Trans>
      </p>
    );
  if (stain?.count_hidden === true)
    return (
      <Hint>
        <Trans>
          You are counting this slide in a task. Other counts show once you have submitted.
        </Trans>
      </Hint>
    );
  const earlier = stain?.status === "ready" && stain.count.revision > 0;
  if (finished.length === 0 && !earlier)
    return (
      <>
        <Hint>
          <Trans>
            No finished count yet. In a counting task people choose where positive begins and
            correct single cells.
          </Trans>
        </Hint>
        <OnlyNuclei />
      </>
    );
  return (
    <>
      {finished.length === 0 ? null : (
        <ul className="m-0 grid list-none gap-3 p-0">
          {finished.map((count) => (
            <Finished
              key={`${count.task_id}-${count.user_id ?? "shared"}`}
              count={count}
              place={place}
            />
          ))}
        </ul>
      )}
      {earlier ? <EarlierCount setId={setId} /> : null}
    </>
  );
}

function CreateCountingTask({ setId, place }: { setId: string; place: Place }) {
  const { t } = useLingui();
  const navigate = useNavigate();
  const allowed = useCanStartTask(place.projectId, false);
  if (!allowed) return null;
  const search = new URLSearchParams({ kind: "count", slide: place.slideId, resultSet: setId });
  return (
    <Button
      size="sm"
      className="justify-self-start"
      data-testid="create-counting-task"
      title={t`Open the new task form with this slide and its result filled in`}
      onClick={() =>
        void navigate({ href: `/projects/${place.projectId}/tasks/new?${search.toString()}` })
      }
    >
      <Icon name="plus" />
      <Trans>Create a counting task</Trans>
    </Button>
  );
}

export function StainPanel({ set, place }: { set: ResultSet; place: Place }) {
  const { t } = useLingui();
  const [open, setOpen] = useState(false);
  return (
    <DockCard section="objects" order={open ? -1 : 8}>
      <Zone
        title={<Trans>Stained cells</Trans>}
        aria-label={t`Stained cells in ${set.name}`}
        data-testid="stain-panel"
        end={
          <span className="flex items-center gap-1">
            {open ? <ShareHelp /> : null}
            <Button
              size="sm"
              variant="ghost"
              aria-expanded={open}
              aria-label={
                open
                  ? t`Close the counts of stained cells`
                  : t`Show the counts of stained cells in ${set.name}`
              }
              onClick={() => setOpen((now) => !now)}
            >
              {open ? t`Close` : t`Show`}
            </Button>
          </span>
        }
      >
        {open ? (
          <>
            <Counts setId={set.id} place={place} />
            <CreateCountingTask setId={set.id} place={place} />
          </>
        ) : null}
      </Zone>
    </DockCard>
  );
}
