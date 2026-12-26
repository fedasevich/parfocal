import { Trans, useLingui } from "@lingui/react/macro";
import type {
  CellClass,
  Measured,
  RegionMeasurement,
  RegionMeasurements,
  SlideMeasurements,
} from "@parfocal/api-client";
import { Button } from "@parfocal/ui/components/button";
import { ClassSwatch } from "@parfocal/ui/components/marks";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@parfocal/ui/components/select";
import { SkeletonTableRows } from "@parfocal/ui/components/skeleton-layouts";
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
  TableSortHead,
} from "@parfocal/ui/components/table";
import { nextSort, sortDirectionOf } from "@parfocal/ui/lib/table-state";
import { type KeyboardEvent, type ReactNode, useState } from "react";
import { narrowWindow, useMedia } from "../../shell/use-media.ts";
import {
  areaDecimals,
  classColumns,
  columnsOf,
  densityDecimals,
  everyRegion,
  firstSort,
  fixedText,
  groupsOf,
  highestDensity,
  pageOfRegions,
  type RegionSort,
  regionLabel,
  type SortKey,
} from "./region-rows.ts";

function ClassMark({ name, colour }: { name: string; colour: string | null }) {
  return (
    <span className="flex min-w-0 items-center gap-1.5">
      <ClassSwatch color={colour ?? "var(--fg-faint)"} />
      <span className="line-clamp-2 min-w-0 text-left wrap-anywhere whitespace-normal" title={name}>
        {name}
      </span>
    </span>
  );
}

function Density({
  value,
  most,
  decimals,
}: {
  value: number | null;
  most: number;
  decimals: number;
}) {
  return (
    <span className="relative block min-w-24 px-1 text-right text-fg tabular-nums">
      {value !== null && most > 0 ? (
        <span
          aria-hidden="true"
          className="absolute inset-y-0 right-0 rounded-[2px] bg-[color-mix(in_srgb,var(--accent)_24%,transparent)]"
          style={{ width: `${(100 * value) / most}%` }}
        />
      ) : null}
      <span className="relative">{fixedText(value, decimals)}</span>
    </span>
  );
}

type Looks = {
  mm2: boolean;
  cells: boolean;
  named: boolean;
  classes: CellClass[];
  area: number;
  density: number;
  most: number;
};

function Numbers({ row, looks, bar }: { row: Measured; looks: Looks; bar: boolean }) {
  return (
    <>
      {looks.mm2 ? (
        <TableCell kind="number">{fixedText(row.area_mm2, looks.area)}</TableCell>
      ) : null}
      {looks.cells ? (
        <>
          <TableCell kind="number">{fixedText(row.cells, 0)}</TableCell>
          {looks.classes.map((item, at) => (
            <TableCell key={item.name} kind="number">
              {fixedText(row.cells_by_class[at] ?? null, 0)}
            </TableCell>
          ))}
          {looks.mm2 ? (
            <TableCell kind="number">
              <Density
                value={row.cells_per_mm2}
                most={bar ? looks.most : 0}
                decimals={looks.density}
              />
            </TableCell>
          ) : null}
        </>
      ) : null}
    </>
  );
}

function PhoneCells({ first, row, looks }: { first: ReactNode; row: Measured; looks: Looks }) {
  const number = "px-1.5 text-right text-fg tabular-nums last:pr-3.5";
  return (
    <>
      <TableCell className="w-full py-1 pl-3.5 wrap-anywhere whitespace-normal">{first}</TableCell>
      {looks.mm2 ? (
        <TableCell className={number}>{fixedText(row.area_mm2, looks.area)}</TableCell>
      ) : null}
      {looks.cells ? <TableCell className={number}>{fixedText(row.cells, 0)}</TableCell> : null}
      {looks.cells && looks.mm2 ? (
        <TableCell className={number}>{fixedText(row.cells_per_mm2, looks.density)}</TableCell>
      ) : null}
    </>
  );
}

function Reasons({ found }: { found: RegionMeasurements }) {
  const without = found.slides.filter((slide) => !slide.pixel_size_known && slide.regions.length);
  const missing = without.length;
  const all = found.slides.length;
  if (!missing) return null;
  return (
    <p className="m-0 px-3.5 py-2 text-body-sm text-fg-dim" data-testid="no-pixel-size">
      {all === 1 ? (
        <Trans>
          This slide has no pixel size, so its regions have no mm² values. Upload the slide in a
          format that stores the pixel size to get them.
        </Trans>
      ) : (
        <Trans>
          {missing} of {all} slides have no pixel size, so their regions have no mm² values and the
          total has none either. Upload them in a format that stores the pixel size to get them.
        </Trans>
      )}
    </p>
  );
}

export function RegionTableSkeleton() {
  const { t } = useLingui();
  const narrow = useMedia(narrowWindow);
  return (
    <Table>
      {narrow ? null : (
        <TableHeader>
          <TableRow>
            <TableHead>{t`Region`}</TableHead>
            <TableHead>{t`Region class`}</TableHead>
            <TableHead className="text-right">{t`Area, mm²`}</TableHead>
            <TableHead className="text-right">{t`All cells`}</TableHead>
          </TableRow>
        </TableHeader>
      )}
      <TableBody>
        <SkeletonTableRows label={t`Loading the measurements`} rows={5} columns={narrow ? 1 : 4} />
      </TableBody>
    </Table>
  );
}

export function RegionTable({
  found,
  renderRegion,
  renderSlide,
  selected = null,
  onPick,
  onPoint,
  sticky = false,
}: {
  found: RegionMeasurements;
  renderRegion?: ((slide: SlideMeasurements, row: RegionMeasurement) => ReactNode) | undefined;
  renderSlide?: ((slide: SlideMeasurements) => ReactNode) | undefined;
  selected?: number | null;
  onPick?: ((row: RegionMeasurement) => void) | undefined;
  onPoint?: ((row: RegionMeasurement | null) => void) | undefined;
  sticky?: boolean;
}) {
  const { t } = useLingui();
  const narrow = useMedia(narrowWindow);
  const [sort, setSort] = useState<RegionSort>(firstSort);
  const [limit, setLimit] = useState(pageOfRegions);
  const [more, setMore] = useState(false);
  const regions = everyRegion(found);
  const has = columnsOf(found);
  const looks: Looks = {
    ...has,
    classes: more ? found.classes : found.classes.slice(0, classColumns),
    area: areaDecimals(regions),
    density: densityDecimals(regions),
    most: highestDensity(regions),
  };
  const groups = groupsOf(found, sort, limit);
  const hiddenClasses = found.classes.length - classColumns;
  const left = regions.length - Math.min(limit, regions.length);
  if (!regions.length)
    return (
      <p className="m-0 px-3.5 py-6 text-body-sm text-fg-dim">
        <Trans>This AI result has no regions to measure.</Trans>
      </p>
    );
  const head = (key: SortKey, label: ReactNode, numeric = true) => (
    <TableSortHead
      key={key}
      numeric={numeric}
      direction={sortDirectionOf(sort, key)}
      onSort={() => setSort((now) => nextSort(now, key) ?? firstSort)}
      className={sticky ? "sticky top-0 z-10 bg-surf-panel" : undefined}
    >
      {label}
    </TableSortHead>
  );
  const sorts: { key: SortKey; label: string }[] = [
    { key: "region", label: t`Region number` },
    ...(has.named ? [{ key: "class" as const, label: t`Region class` }] : []),
    ...(has.mm2 ? [{ key: "area" as const, label: t`Largest area` }] : []),
    ...(has.cells ? [{ key: "cells" as const, label: t`Most cells` }] : []),
    ...(has.cells && has.mm2 ? [{ key: "density" as const, label: t`Most cells per mm²` }] : []),
  ];
  const rowProps = (row: RegionMeasurement) =>
    onPick
      ? {
          tabIndex: 0,
          className:
            "cursor-pointer scroll-mt-14 scroll-mb-12 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent focus-visible:outline-solid",
          onClick: () => onPick(row),
          onPointerEnter: () => onPoint?.(row),
          onPointerLeave: () => onPoint?.(null),
          onFocus: () => onPoint?.(row),
          onBlur: () => onPoint?.(null),
          onKeyDown: (event: KeyboardEvent) => {
            if (event.key !== "Enter" && event.key !== " ") return;
            event.preventDefault();
            onPick(row);
          },
        }
      : { className: "scroll-mt-14 scroll-mb-12" };
  const name = (slide: SlideMeasurements, row: RegionMeasurement) =>
    renderRegion ? renderRegion(slide, row) : <b>{regionLabel(row)}</b>;
  const spare = 1 + (has.named ? 1 : 0);
  const wide =
    spare + (has.mm2 ? 1 : 0) + (has.cells ? 1 + looks.classes.length + (has.mm2 ? 1 : 0) : 0);
  const phone = 1 + (has.mm2 ? 1 : 0) + (has.cells ? 1 : 0) + (has.cells && has.mm2 ? 1 : 0);
  const phoneHead = "px-1.5 text-right last:pr-3.5";
  return (
    <>
      <Reasons found={found} />
      {narrow ? (
        <div className="px-3.5 py-2">
          <Select
            value={sort.key}
            onValueChange={(key) => {
              if (!key) return;
              const upward = key === "region" || key === "class";
              setSort({ key, direction: upward ? "ascending" : "descending" });
            }}
          >
            <SelectTrigger aria-label={t`Order of the regions`} className="w-full">
              <SelectValue>{sorts.find((item) => item.key === sort.key)?.label}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              {sorts.map((item) => (
                <SelectItem key={item.key} value={item.key}>
                  {item.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      ) : hiddenClasses > 0 ? (
        <div className="flex justify-end px-3.5 pb-1">
          <Button
            size="sm"
            variant="ghost"
            aria-pressed={more}
            onClick={() => setMore((on) => !on)}
          >
            {more ? (
              <Trans>Fewer cell classes</Trans>
            ) : (
              <Trans>More cell classes ({hiddenClasses})</Trans>
            )}
          </Button>
        </div>
      ) : null}
      <Table
        scrollLabel={t`Measurements per region`}
        containerClassName={sticky ? "min-h-0 flex-1 overflow-auto" : undefined}
      >
        {narrow ? (
          <TableHeader>
            <TableRow>
              <TableHead className="pl-3.5">{t`Region`}</TableHead>
              {has.mm2 ? <TableHead className={phoneHead}>{t`Area, mm²`}</TableHead> : null}
              {has.cells ? <TableHead className={phoneHead}>{t`Cells`}</TableHead> : null}
              {has.cells && has.mm2 ? (
                <TableHead className={phoneHead}>{t`Per mm²`}</TableHead>
              ) : null}
            </TableRow>
          </TableHeader>
        ) : (
          <TableHeader>
            <TableRow>
              {head("region", t`Region`, false)}
              {has.named ? head("class", t`Region class`, false) : null}
              {has.mm2 ? head("area", t`Area, mm²`) : null}
              {has.cells ? head("cells", t`All cells`) : null}
              {has.cells
                ? looks.classes.map((item, at) =>
                    head(
                      `class-${at}`,
                      <span className="inline-flex max-w-40">
                        <ClassMark name={item.name} colour={item.colour} />
                      </span>,
                    ),
                  )
                : null}
              {has.cells && has.mm2 ? head("density", t`Cells per mm²`) : null}
            </TableRow>
          </TableHeader>
        )}
        {groups.map(({ slide, rows }) => (
          <TableBody key={slide.slide_id}>
            {renderSlide ? (
              <TableRow className="hover:bg-transparent">
                <th
                  scope="rowgroup"
                  colSpan={narrow ? phone : wide}
                  className="px-3.5 pt-4 pb-1.5 text-left text-body-sm font-semibold text-fg"
                >
                  {renderSlide(slide)}
                </th>
              </TableRow>
            ) : null}
            {rows.map((row) => (
              <TableRow
                key={row.number}
                selected={selected === row.number}
                data-region={row.number}
                {...rowProps(row)}
              >
                {narrow ? (
                  <PhoneCells
                    row={row}
                    looks={looks}
                    first={
                      <span className="flex items-center gap-1 max-[22rem]:flex-wrap">
                        {name(slide, row)}
                        {row.class_name ? (
                          <ClassMark name={row.class_name} colour={row.colour} />
                        ) : null}
                      </span>
                    }
                  />
                ) : (
                  <>
                    <TableCell>{name(slide, row)}</TableCell>
                    {has.named ? (
                      <TableCell className="max-w-56">
                        {row.class_name ? (
                          <ClassMark name={row.class_name} colour={row.colour} />
                        ) : null}
                      </TableCell>
                    ) : null}
                    <Numbers row={row} looks={looks} bar />
                  </>
                )}
              </TableRow>
            ))}
          </TableBody>
        ))}
        <TableFooter
          className={
            sticky
              ? "sticky bottom-0 border-t-0 bg-surf-panel [&_td]:shadow-[inset_0_1px_0_var(--line-strong)]"
              : undefined
          }
        >
          <TableRow>
            {narrow ? (
              <PhoneCells row={found.total} looks={looks} first={<b>{t`Total`}</b>} />
            ) : (
              <>
                <TableCell colSpan={spare}>
                  <b>
                    <Trans>Total</Trans>
                  </b>
                </TableCell>
                <Numbers row={found.total} looks={looks} bar={false} />
              </>
            )}
          </TableRow>
        </TableFooter>
      </Table>
      {left > 0 ? (
        <div className="px-3.5 py-2">
          <Button size="sm" onClick={() => setLimit((now) => now + pageOfRegions)}>
            <Trans>Show more regions ({left} left)</Trans>
          </Button>
        </div>
      ) : null}
      <p className="m-0 px-3.5 py-2 text-caption text-fg-dim">
        <Trans>
          Measured on the AI result, without the reviewers' changes. A cell belongs to a region when
          its centre lies inside. Where regions overlap, the total counts the cells and the area
          once.
        </Trans>
      </p>
    </>
  );
}
