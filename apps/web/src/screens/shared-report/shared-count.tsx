import { useLingui } from "@lingui/react/macro";
import type { SharedCount } from "@parfocal/api-client";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@parfocal/ui/components/table";
import { Zone } from "@parfocal/ui/components/zone";
import { shareText } from "../../viewer/count/count-model.ts";

const cells = (count: number) => count.toLocaleString("en-GB");

export function SharedCountTable({ count }: { count: SharedCount }) {
  const { t } = useLingui();
  const own = count.way === "own";
  const left = count.slides - count.slides_ready;
  return (
    <Zone title={t`Stained cells`} data-testid="shared-count">
      <p className="m-0 text-body-sm text-fg-dim">
        {own
          ? t`Each person counted alone. People are named by letters.`
          : t`The people of each slide shared one count.`}{" "}
        {left > 0 ? t`${left} of ${count.slides} slides are not finished and not shown.` : null}
      </p>
      {count.rows.length === 0 ? null : (
        <Table scrollLabel={t`Stained cells`} aria-label={t`Stained cells`}>
          <TableHeader>
            <TableRow>
              <TableHead scope="col">{t`Slide`}</TableHead>
              {own ? <TableHead scope="col">{t`Person`}</TableHead> : null}
              <TableHead scope="col" className="text-right">{t`Positive share`}</TableHead>
              <TableHead scope="col" className="text-right">{t`Possible range`}</TableHead>
              <TableHead scope="col" className="text-right">{t`Counted cells`}</TableHead>
              <TableHead scope="col" className="text-right">{t`Undefined cells`}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {count.rows.map((row) => (
              <TableRow key={`${row.slide}-${row.person ?? ""}`}>
                <TableCell className="text-fg">{t`Slide ${row.slide}`}</TableCell>
                {own ? <TableCell className="text-fg">{row.person}</TableCell> : null}
                <TableCell kind="number" className="text-fg">
                  {row.not_countable
                    ? t`Cannot be counted`
                    : shareText(row.positive_share ?? null) || t`No cells`}
                </TableCell>
                <TableCell kind="number" className="text-fg">
                  {row.undefined > 0 && !row.not_countable
                    ? t`${shareText(row.share_low ?? null)} to ${shareText(row.share_high ?? null)}`
                    : ""}
                </TableCell>
                <TableCell kind="number" className="text-fg">
                  {row.not_countable ? "" : cells(row.positive + row.negative)}
                </TableCell>
                <TableCell kind="number" className="text-fg">
                  {row.not_countable ? "" : cells(row.undefined)}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </Zone>
  );
}
