import { Trans, useLingui } from "@lingui/react/macro";
import { undeleteProject, useListDeletedProjects } from "@parfocal/api-client";
import { NameCell } from "@parfocal/ui/components/admin";
import { Button } from "@parfocal/ui/components/button";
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
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { relativeDay } from "../format.ts";
import { projectColour } from "../palette.ts";
import { okData } from "../placeholder.tsx";
import { failureText } from "../project/new-forms-model.ts";
import type { Notify } from "./common.tsx";

export function DeletedProjectsZone({ notify }: { notify: Notify }) {
  const { t } = useLingui();

  const queryClient = useQueryClient();
  const deletedList = okData(useListDeletedProjects().data);
  const deleted = deletedList ?? [];
  const [busy, setBusy] = useState<string | null>(null);
  const restore = async (id: string, code: string, name: string) => {
    setBusy(id);
    try {
      await undeleteProject(id);
      await queryClient.invalidateQueries();
      notify(t`${code} ${name} is back in every list.`);
    } catch (error) {
      notify(failureText(error).failure);
    } finally {
      setBusy(null);
    }
  };
  return (
    <TableCard
      title={t`Deleted projects`}
      end={
        <span className="text-body-sm text-fg-dim">
          <Trans>{deleted.length} deleted</Trans>
        </span>
      }
    >
      <Table data-testid="deleted-projects">
        <TableHeader>
          <TableRow>
            <TableHead>
              <Trans>Project</Trans>
            </TableHead>
            <TableHead>
              <Trans>Deleted</Trans>
            </TableHead>
            <TableHead />
          </TableRow>
        </TableHeader>
        <TableBody>
          {deletedList === undefined ? (
            <SkeletonTableRows label={t`Loading deleted projects`} rows={4} columns={3} />
          ) : null}
          {deleted.map((project) => (
            <TableRow key={project.id}>
              <TableCell>
                <NameCell
                  lead={
                    <i
                      aria-hidden="true"
                      className="block size-3 rounded-[3px]"
                      style={{ background: projectColour(project.colour) }}
                    />
                  }
                  title={project.name}
                  sub={<span className="font-mono">{project.code}</span>}
                />
              </TableCell>
              <TableCell>{relativeDay(new Date(project.deleted_at), new Date())}</TableCell>
              <TableCell>
                <span className="flex items-center justify-end">
                  <Button
                    size="sm"
                    busy={busy === project.id}
                    aria-label={t`Restore ${project.name}`}
                    onClick={() => void restore(project.id, project.code, project.name)}
                  >
                    <Trans>Restore</Trans>
                  </Button>
                </span>
              </TableCell>
            </TableRow>
          ))}
          {deletedList !== undefined && deleted.length === 0 ? (
            <TableEmpty
              colSpan={3}
              data-testid="deleted-projects-empty"
              title={t`No deleted projects`}
            >
              <Trans>
                Projects you delete wait here until you restore them. Only owners see this list.
              </Trans>
            </TableEmpty>
          ) : null}
        </TableBody>
      </Table>
    </TableCard>
  );
}
