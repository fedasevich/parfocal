import { Trans, useLingui } from "@lingui/react/macro";
import type { StainTable } from "@parfocal/api-client";
import { Button } from "@parfocal/ui/components/button";
import { Icon } from "@parfocal/ui/components/icon";
import { Popover, PopoverContent, PopoverTrigger } from "@parfocal/ui/components/popover";
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@parfocal/ui/components/table";
import { Hint } from "@parfocal/ui/components/zone";

const outsideWarning = 0.4;
const missedNucleiPoints = 2;
const regionsShown = 6;

export function OnlyNuclei() {
  return (
    <Hint>
      <Trans>
        For stains in the nucleus such as Ki-67, ER and PR. Not for HER2 or PD-L1, which are read on
        the cell membrane.
      </Trans>
    </Hint>
  );
}

export function ShareHelp() {
  const { t } = useLingui();
  return (
    <Popover>
      <PopoverTrigger
        render={
          <Button
            size="icon-xs"
            variant="ghost"
            aria-label={t`What the percentage covers`}
            title={t`What the percentage covers`}
            data-testid="stain-help"
          />
        }
      >
        <Icon name="help" size="sm" className="size-4!" />
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 gap-2 p-3.5" data-testid="stain-about">
        <strong className="text-body-sm font-semibold">
          <Trans>What the percentage covers</Trans>
        </strong>
        <Hint>
          <Trans>
            Positive cells of all positive and negative ones. Undefined cells and cells left out are
            not in it.
          </Trans>
        </Hint>
        <Hint>
          <Trans>
            Without chosen regions every cell of the result counts, also outside the tumor.
          </Trans>
        </Hint>
        <Hint>
          <Trans>
            Nuclei the model missed can move the percentage by about {missedNucleiPoints} points.
          </Trans>
        </Hint>
        <Hint>
          <Trans>
            Marking ink and dark pigment look like stain. Select those cells and leave them out.
          </Trans>
        </Hint>
        <OnlyNuclei />
      </PopoverContent>
    </Popover>
  );
}

export function OutsideWarning({ outside }: { outside: number }) {
  if (outside <= outsideWarning) return null;
  return (
    <p role="status" className="m-0 text-body-sm text-warn" data-testid="stain-outside">
      <Trans>
        {Math.round(outside * 100)}% of the brown near the cells lies outside every cell. Check that
        no stained nuclei are missing.
      </Trans>
    </p>
  );
}

export function RegionShares({ table }: { table: StainTable | undefined }) {
  if (table === undefined || table.regions.length === 0) return null;
  const more = table.regions.length - regionsShown;
  return (
    <Table className="w-full text-body-sm" data-testid="stain-regions">
      <TableHeader>
        <TableRow>
          <TableHead className="font-normal">
            <Trans>Region</Trans>
          </TableHead>
          <TableHead className="text-right font-normal">
            <Trans>Positive share</Trans>
          </TableHead>
          <TableHead className="text-right font-normal">
            <Trans>Counted cells</Trans>
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {table.regions.slice(0, regionsShown).map((row) => (
          <TableRow key={`${row.source}-${row.object}`} className="tabular-nums text-fg">
            <TableCell>{row.object}</TableCell>
            <TableCell className="text-right">
              {row.positive_share === null ? (
                <Trans>No cells</Trans>
              ) : (
                `${(row.positive_share * 100).toFixed(1)}%`
              )}
            </TableCell>
            <TableCell className="text-right">
              {(row.positive + row.negative).toLocaleString("en-GB")}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
      {more > 0 ? (
        <TableCaption className="caption-bottom pt-1 text-left text-fg-dim">
          <Trans>{more} more in the CSV file</Trans>
        </TableCaption>
      ) : null}
    </Table>
  );
}
