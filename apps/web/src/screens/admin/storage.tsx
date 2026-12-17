import { Trans, useLingui } from "@lingui/react/macro";
import { type StorageUsage, useGetStorageUsage } from "@parfocal/api-client";
import { NameCell, SettingRow, StorageBar, type StoragePart } from "@parfocal/ui/components/admin";
import { Icon } from "@parfocal/ui/components/icon";
import { Skeleton, SkeletonLine } from "@parfocal/ui/components/skeleton";
import {
  SkeletonGroup,
  SkeletonSettingRows,
  SkeletonTableRows,
} from "@parfocal/ui/components/skeleton-layouts";
import {
  Table,
  TableBody,
  TableCell,
  TableEmpty,
  TableHead,
  TableHeader,
  TableRow,
} from "@parfocal/ui/components/table";
import { TableCard } from "@parfocal/ui/components/table-card";
import { StatusTag } from "@parfocal/ui/components/tag";
import { Zone } from "@parfocal/ui/components/zone";
import { useState } from "react";
import { projectColour } from "../palette.ts";
import { okData } from "../placeholder.tsx";
import type { Notify } from "./common.tsx";
import { RetentionZone } from "./retention.tsx";
import {
  barTotalTb,
  fullness,
  projectShare,
  sizeText,
  sourceState,
  spaceParts,
} from "./storage-model.ts";

export const storageParts = (usage: StorageUsage): StoragePart[] =>
  spaceParts(usage).map(({ label, tb, colour }) => ({ label, tb, colour }));

const sourceIcon = (kind: string) =>
  kind === "dicomweb" ? "slides" : kind === "https" ? "link" : "folder";

function SpaceNote({ usage }: { usage: StorageUsage }) {
  const state = fullness(usage);
  if (state === "nearly-full")
    return (
      <StatusTag tone="warn">
        <Trans>Nearly full</Trans>
      </StatusTag>
    );
  if (state === "full")
    return (
      <StatusTag tone="warn">
        <Trans>Full</Trans>
      </StatusTag>
    );
  return null;
}

function StorageSkeleton({ notify }: { notify: Notify }) {
  const { t } = useLingui();
  return (
    <>
      <SkeletonGroup label={t`Loading storage`} className="grid grid-cols-2 gap-(--space-zone)">
        <Zone title={t`Space`} aria-hidden="true">
          <SkeletonLine width="40%" className="text-page-title" />
          <Skeleton className="h-2 w-full rounded-full" />
          <SkeletonLine width="80%" className="text-caption" />
          <SkeletonLine width="20%" className="mt-2 text-caption" />
          {[0, 1, 2, 3].map((row) => (
            <SkeletonLine key={row} width="100%" className="text-body-sm" />
          ))}
        </Zone>
        <Zone title={t`Rules for sources`}>
          <SkeletonSettingRows label={t`Loading rules for sources`} rows={3} />
        </Zone>
      </SkeletonGroup>
      <RetentionZone notify={notify} />
      <TableCard title={t`Sources`}>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>
                <Trans>Source</Trans>
              </TableHead>
              <TableHead>
                <Trans>Address</Trans>
              </TableHead>
              <TableHead>
                <Trans>New slides</Trans>
              </TableHead>
              <TableHead>
                <Trans>State</Trans>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            <SkeletonTableRows label={t`Loading sources`} rows={3} columns={4} />
          </TableBody>
        </Table>
      </TableCard>
    </>
  );
}

export function StorageSection({ notify }: { notify: Notify }) {
  const { t } = useLingui();

  const usage = okData(useGetStorageUsage().data);
  const [rules, setRules] = useState<Record<string, boolean>>({});
  if (usage === undefined) return <StorageSkeleton notify={notify} />;
  return (
    <>
      <div className="grid grid-cols-2 gap-(--space-zone)">
        <Zone title={t`Space`} end={<SpaceNote usage={usage} />}>
          <StorageBar
            totalTb={barTotalTb(usage)}
            parts={storageParts(usage)}
            foot={
              <Trans>
                Read in place, not counted:{" "}
                <span className="font-mono">{sizeText(usage.in_place_bytes)}</span> stays on your
                sources
              </Trans>
            }
          />
          <div className="mt-2 text-caption font-semibold text-fg-dim">
            <Trans>By project</Trans>
          </div>
          {usage.by_project.length === 0 ? (
            <p className="text-body-sm text-fg-dim">
              <Trans>No projects yet.</Trans>
            </p>
          ) : (
            <ul aria-label={t`Space by project`} className="m-0 grid list-none gap-2.5 p-0">
              {usage.by_project.map((row) => (
                <li
                  key={row.project.id}
                  className="grid grid-cols-[10px_minmax(0,1fr)_auto] items-center gap-x-2.5 gap-y-1 text-body-sm"
                >
                  <i
                    className="size-2.5 rounded-full"
                    style={{ background: projectColour(row.colour) }}
                  />
                  <b className="truncate font-medium text-fg">{row.project.name}</b>
                  <span className="font-mono text-fg-dim">
                    {row.cap_gb ? t`${row.gb} of ${row.cap_gb} GB` : sizeText(row.bytes)}
                  </span>
                  <span className="col-span-2 col-start-2 h-1 overflow-hidden rounded-full bg-track">
                    <i
                      className="block h-full rounded-full"
                      style={{
                        width: `${projectShare(row.bytes, usage).toFixed(1)}%`,
                        background: projectColour(row.colour),
                      }}
                    />
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Zone>
        <Zone title={t`Rules for sources`}>
          <div>
            {usage.rules.map((rule) => (
              <SettingRow
                key={rule.key}
                label={rule.label}
                detail={rule.detail}
                on={rules[rule.key] ?? rule.on}
                locked={rule.locked}
                onChange={(on) => setRules({ ...rules, [rule.key]: on })}
              />
            ))}
          </div>
        </Zone>
      </div>
      <RetentionZone notify={notify} />
      <TableCard
        title={t`Sources`}
        end={
          <span className="text-body-sm text-fg-dim">
            <Trans>{usage.sources.length} sources</Trans>
          </span>
        }
      >
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>
                <Trans>Source</Trans>
              </TableHead>
              <TableHead>
                <Trans>Address</Trans>
              </TableHead>
              <TableHead>
                <Trans>New slides</Trans>
              </TableHead>
              <TableHead>
                <Trans>State</Trans>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {usage.sources.map((source) => {
              const state = sourceState(source);
              return (
                <TableRow key={source.id}>
                  <TableCell>
                    <NameCell
                      lead={<Icon name={sourceIcon(source.kind)} />}
                      title={source.name}
                      sub={source.access}
                    />
                  </TableCell>
                  <TableCell className="font-mono">{source.address}</TableCell>
                  <TableCell>
                    {source.new_slides === "copied" ? t`Copied` : t`Read in place`}
                  </TableCell>
                  <TableCell>
                    <StatusTag tone={state.tone}>{state.text}</StatusTag>
                  </TableCell>
                </TableRow>
              );
            })}
            {usage.sources.length === 0 ? (
              <TableEmpty colSpan={4} data-testid="sources-empty" title={t`No saved sources yet`}>
                <Trans>Save one when you import slides from a link or a bucket.</Trans>
              </TableEmpty>
            ) : null}
          </TableBody>
        </Table>
      </TableCard>
    </>
  );
}
