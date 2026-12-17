import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { Trans, useLingui } from "@lingui/react/macro";
import {
  exportAuditEvents,
  type NamedAuditEvent,
  useListAuditEvents,
  useListProjectSlides,
  useListProjects,
  useListTenantMembers,
} from "@parfocal/api-client";
import { Button } from "@parfocal/ui/components/button";
import { FilterChip } from "@parfocal/ui/components/filter-chip";
import { Icon } from "@parfocal/ui/components/icon";
import { Person } from "@parfocal/ui/components/person";
import { SkeletonTableRows } from "@parfocal/ui/components/skeleton-layouts";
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
import { useState } from "react";
import { now } from "../../clock.ts";
import { daysBetween, formatClock, formatDayMonth, plural } from "../format.ts";
import { usePeople } from "../people.ts";
import { okData } from "../placeholder.tsx";
import {
  type AuditFilter,
  type AuditPeriod,
  auditFileName,
  auditGroups,
  auditLabel,
  auditParams,
  auditPeriods,
  auditSlideRef,
  periodTitle,
} from "./audit-model.ts";
import type { Notify } from "./common.tsx";
import { SystemActor } from "./overview.tsx";

const auditFlags: Record<string, { text: MessageDescriptor; tone: "warn" | "bad" }> = {
  "decision.changed-after-sign-off": { text: msg`After sign-off`, tone: "warn" },
  "project.emergency-access": { text: msg`Emergency`, tone: "bad" },
  "webhook.rejected": { text: msg`Rejected`, tone: "bad" },
};

type FilterProps = { filter: AuditFilter; onFilter: (next: AuditFilter) => void };

function whenText(at: Date, today: Date): string {
  const clock = formatClock(at);
  return daysBetween(at, today) === 0 ? clock : `${formatDayMonth(at)} ${clock}`;
}

function OnSlide({ projectId, slideId }: { projectId: string; slideId: string }) {
  const slides = okData(useListProjectSlides(projectId).data);
  const label = slides?.find((slide) => slide.id === slideId)?.label;
  return (
    <span className="text-fg-dim" data-slot="audit-slide">
      {label ? <Trans>on slide {label}</Trans> : <Trans>on a slide</Trans>}
    </span>
  );
}

function Actor({ event }: { event: NamedAuditEvent }) {
  const personOf = usePeople();
  const person = personOf(event.actor_user_id);
  if (person) return <Person person={person} size={20} />;
  if (event.actor_name) return <span>{event.actor_name}</span>;
  if (event.actor_kind === "member" || event.actor_kind === "user") {
    return (
      <span className="text-fg-dim">
        <Trans>A member</Trans>
      </span>
    );
  }
  return <SystemActor />;
}

export function AuditSection({ filter, onFilter }: FilterProps) {
  const { t } = useLingui();

  const today = now();
  const eventList = okData(useListAuditEvents(auditParams(filter, today)).data);
  const events = eventList ?? [];
  const filtered = Object.values(filter).some((value) => value !== undefined);
  const members = okData(useListTenantMembers().data) ?? [];
  const projects = okData(useListProjects().data) ?? [];
  const codeOf = new Map(projects.map((project) => [project.id, project.code]));
  return (
    <TableCard
      title={periodTitle(filter.period)}
      end={<span className="text-body-sm text-fg-dim">{plural(events.length, "event")}</span>}
      toolbar={
        <div className="flex flex-wrap gap-2.5">
          <FilterChip
            label={t`Person`}
            anyLabel={t`Everyone`}
            options={members.map((member) => ({
              value: member.user_id,
              label: member.display_name,
            }))}
            value={filter.person}
            onValueChange={(person) => onFilter({ ...filter, person })}
          />
          <FilterChip
            label={t`Project`}
            anyLabel={t`All projects`}
            options={projects.map((project) => ({
              value: project.id,
              label: project.name,
              hint: project.code,
            }))}
            value={filter.project}
            onValueChange={(project) => onFilter({ ...filter, project })}
          />
          <FilterChip
            label={t`Time`}
            anyLabel={t`Any time`}
            options={auditPeriods.map(({ value, label }) => ({ value, label }))}
            value={filter.period}
            onValueChange={(period) =>
              onFilter({ ...filter, period: period as AuditPeriod | undefined })
            }
          />
          <FilterChip
            label={t`Action`}
            anyLabel={t`All actions`}
            options={auditGroups}
            value={filter.group}
            onValueChange={(group) => onFilter({ ...filter, group })}
          />
          {filtered ? (
            <Button size="sm" variant="ghost" onClick={() => onFilter({})}>
              <Trans>Clear filters</Trans>
            </Button>
          ) : null}
        </div>
      }
    >
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>
              <Trans>When</Trans>
            </TableHead>
            <TableHead>
              <Trans>Who</Trans>
            </TableHead>
            <TableHead>
              <Trans>What</Trans>
            </TableHead>
            <TableHead>
              <Trans>Project</Trans>
            </TableHead>
            <TableHead />
          </TableRow>
        </TableHeader>
        <TableBody>
          {eventList === undefined ? (
            <SkeletonTableRows label={t`Loading events`} rows={4} columns={5} />
          ) : null}
          {events.map((event) => {
            const flag = auditFlags[event.action];
            const slideRef = auditSlideRef(event);
            const project =
              event.target_type === "project" && event.target_id
                ? codeOf.get(event.target_id)
                : slideRef
                  ? codeOf.get(slideRef.projectId)
                  : undefined;
            return (
              <TableRow key={event.id}>
                <TableCell className="font-mono">
                  {whenText(new Date(event.occurred_at), today)}
                </TableCell>
                <TableCell>
                  <Actor event={event} />
                </TableCell>
                <TableCell>
                  {auditLabel(event.action)}
                  {slideRef ? (
                    <>
                      {" "}
                      <OnSlide {...slideRef} />
                    </>
                  ) : null}
                </TableCell>
                <TableCell className="font-mono">{project ?? ""}</TableCell>
                <TableCell>
                  {flag ? <StatusTag tone={flag.tone}>{t(flag.text)}</StatusTag> : null}
                </TableCell>
              </TableRow>
            );
          })}
          {eventList !== undefined && events.length === 0 ? (
            <TableEmpty
              colSpan={5}
              data-testid="audit-empty"
              title={filtered ? t`No events match these filters` : t`No events recorded yet`}
              action={
                filtered ? (
                  <Button onClick={() => onFilter({})}>
                    <Trans>Clear filters</Trans>
                  </Button>
                ) : undefined
              }
            >
              {filtered ? (
                <Trans>Widen the time range or clear a filter to see more.</Trans>
              ) : (
                <Trans>Changes to people, projects and settings show up here as they happen.</Trans>
              )}
            </TableEmpty>
          ) : null}
        </TableBody>
      </Table>
    </TableCard>
  );
}

function downloadJson(document: unknown, fileName: string) {
  const blob = new Blob([JSON.stringify(document, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = window.document.createElement("a");
  link.href = url;
  link.download = fileName;
  link.click();
  URL.revokeObjectURL(url);
}

export function AuditExportButton({ filter, notify }: { filter: AuditFilter; notify: Notify }) {
  const { t } = useLingui();

  const [busy, setBusy] = useState(false);
  const run = async () => {
    setBusy(true);
    try {
      const today = now();
      const answer = await exportAuditEvents(auditParams(filter, today));
      if (answer.status !== 200) {
        notify(t`The audit log could not be exported. Try again.`);
        return;
      }
      downloadJson(answer.data, auditFileName(today));
      notify(
        t`Exported ${plural(answer.data.events.length, "event")}, signed with ${answer.data.signature.key_id}.`,
      );
    } catch {
      notify(t`The audit log could not be exported. Try again.`);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Button busy={busy} onClick={() => void run()}>
      <Icon name="download" />
      <Trans>Export signed log</Trans>
    </Button>
  );
}
