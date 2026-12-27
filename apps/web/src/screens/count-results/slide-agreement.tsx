import { Trans, useLingui } from "@lingui/react/macro";
import {
  type CountAgreement,
  getDownloadTaskCountTableUrl,
  type PairNumbers,
  useGetCountAgreement,
} from "@parfocal/api-client";
import { Loader } from "@parfocal/ui/components/loader";
import { Person } from "@parfocal/ui/components/person";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@parfocal/ui/components/table";
import { TableCard } from "@parfocal/ui/components/table-card";
import type { ReactNode } from "react";
import { failedToLoad, LoadFailed } from "../load-failed.tsx";
import { DownloadRegions } from "../measurements/download-regions.tsx";
import { okData } from "../placeholder.tsx";
import { usePeople } from "../project/people.ts";
import { cellsText, kappaText, rangeText, shareText } from "./count-numbers.ts";
import { NotCountable, ShareCell } from "./count-share.tsx";
import { ReopenCount } from "./reopen-count.tsx";

const number = "text-right tabular-nums";

function PeopleTable({
  people: rows,
  renderEnd,
}: {
  people: CountAgreement["people"];
  renderEnd: (userId: string) => ReactNode;
}) {
  const people = usePeople();
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>
            <Trans>Person</Trans>
          </TableHead>
          <TableHead>
            <Trans>Positive share</Trans>
          </TableHead>
          <TableHead className="text-right">
            <Trans>Counted cells</Trans>
          </TableHead>
          <TableHead className="text-right">
            <Trans>Undefined cells</Trans>
          </TableHead>
          <TableHead />
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((row) => (
          <TableRow key={row.user_id} data-testid="count-person">
            <TableCell>
              <Person person={people.byId(row.user_id)} size={22} />
            </TableCell>
            {row.not_countable !== null ? (
              <TableCell colSpan={3}>
                <NotCountable reason={row.not_countable} />
              </TableCell>
            ) : (
              <>
                <TableCell>
                  <ShareCell share={row.positive_share} low={row.share_low} high={row.share_high} />
                </TableCell>
                <TableCell className={number}>{cellsText(row.positive + row.negative)}</TableCell>
                <TableCell className={number}>{cellsText(row.undefined)}</TableCell>
              </>
            )}
            <TableCell className="w-px text-right">{renderEnd(row.user_id)}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

function AgreementCellsOf({ part }: { part: PairNumbers }) {
  const same = shareText(part.same_share);
  const kappa = kappaText(part.kappa);
  return (
    <>
      <TableCell className={number}>{cellsText(part.cells)}</TableCell>
      <TableCell className={number}>{same ?? <Trans>No cells</Trans>}</TableCell>
      <TableCell className={number}>
        {kappa === null ? (
          <Trans>Cannot be computed</Trans>
        ) : (
          <span className="grid">
            {kappa}
            {part.kappa_cells < part.cells ? (
              <small className="text-caption text-fg-dim">
                <Trans>from {cellsText(part.kappa_cells)} cells</Trans>
              </small>
            ) : null}
          </span>
        )}
      </TableCell>
    </>
  );
}

function PairsTable({ pairs }: { pairs: CountAgreement["pairs"] }) {
  const people = usePeople();
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>
            <Trans>Pair</Trans>
          </TableHead>
          <TableHead>
            <Trans>Which cells</Trans>
          </TableHead>
          <TableHead className="text-right">
            <Trans>Cells</Trans>
          </TableHead>
          <TableHead className="text-right">
            <Trans>Same state</Trans>
          </TableHead>
          <TableHead className="text-right">
            <Trans>Cohen's kappa</Trans>
          </TableHead>
        </TableRow>
      </TableHeader>
      {pairs.map((pair) => (
        <TableBody
          key={`${pair.first_user_id}-${pair.second_user_id}`}
          data-testid="count-pair"
          className="border-b border-line last:border-b-0"
        >
          <TableRow className="border-b-0">
            <TableCell className="whitespace-normal">
              <Trans>
                {people.byId(pair.first_user_id).name} and {people.byId(pair.second_user_id).name}
              </Trans>
            </TableCell>
            <TableCell>
              <Trans>Doubtful cells</Trans>
            </TableCell>
            <AgreementCellsOf part={pair.doubtful} />
          </TableRow>
          <TableRow>
            <TableCell />
            <TableCell>
              <Trans>All cells</Trans>
            </TableCell>
            <AgreementCellsOf part={pair.all} />
          </TableRow>
        </TableBody>
      ))}
    </Table>
  );
}

export function SlideAgreement({
  taskId,
  slideId,
  label,
  mayReopen,
}: {
  taskId: string;
  slideId: string;
  label: string;
  mayReopen: boolean;
}) {
  const { t } = useLingui();
  const query = useGetCountAgreement(taskId, slideId);
  const people = usePeople();
  const found = okData(query.data);
  if (failedToLoad(query)) {
    return <LoadFailed title={<Trans>The agreement could not load</Trans>} queries={[query]} />;
  }
  if (found === undefined) return <Loader label={t`Loading the numbers`} />;
  const mean = shareText(found.mean_share);
  const spread = rangeText(found.lowest_share, found.highest_share);
  return (
    <>
      <TableCard
        data-testid="count-people"
        title={<Trans>Share per person on {label}</Trans>}
        sub={
          mean === null ? (
            <Trans>Nobody could count this slide.</Trans>
          ) : spread === null ? (
            <Trans>The mean share is {mean}.</Trans>
          ) : (
            <Trans>
              The mean share is {mean}, and the people range from {spread}.
            </Trans>
          )
        }
        end={<DownloadRegions url={getDownloadTaskCountTableUrl(taskId, slideId)} />}
      >
        <PeopleTable
          people={found.people}
          renderEnd={(id) =>
            mayReopen ? (
              <ReopenCount
                taskId={taskId}
                slideId={slideId}
                person={{ id, name: people.byId(id).name }}
              />
            ) : null
          }
        />
      </TableCard>
      {found.pairs.length > 0 ? (
        <TableCard
          data-testid="count-pairs"
          title={<Trans>Agreement on {label}</Trans>}
          sub={
            <Trans>
              Kappa is the agreement beyond chance, where 1 is full agreement and 0 is what chance
              alone would give. Read the doubtful cells first, because clear background cells make
              every agreement look good.
            </Trans>
          }
          footer={
            <span>
              <Trans>
                Doubtful cells were set by hand by someone, or lie close to a cutoff. Kappa leaves
                out cells that either person kept undefined. The first submitted count of each
                person is compared.
              </Trans>
            </span>
          }
        >
          <PairsTable pairs={found.pairs} />
        </TableCard>
      ) : null}
    </>
  );
}
