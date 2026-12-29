import { Trans, useLingui } from "@lingui/react/macro";
import {
  type ClassMetrics,
  type Rescore,
  type RescoreClass,
  useListProjectResultSets,
  useListRescores,
  useRescoreAgainstFinalLayer,
} from "@parfocal/api-client";
import { InlineError } from "@parfocal/ui/components/banner";
import { Button } from "@parfocal/ui/components/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@parfocal/ui/components/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@parfocal/ui/components/table";
import { useState } from "react";
import { failedToLoad, LoadFailed } from "../load-failed.tsx";
import { okData } from "../placeholder.tsx";

const percent = (value: number | null | undefined) =>
  value === null || value === undefined ? "n/a" : `${(value * 100).toFixed(1)}%`;

const keyOf = (item: { kind: string; class_name: string }) => `${item.kind}/${item.class_name}`;

function SideBySide({ rescore }: { rescore: Rescore }) {
  const { t } = useLingui();
  const originals = new Map<string, ClassMetrics>(
    rescore.original.map((item) => [keyOf(item), item]),
  );
  const scores = new Map<string, RescoreClass>(rescore.scores.map((item) => [keyOf(item), item]));
  const rows = [
    ...rescore.scores,
    ...rescore.original.filter((item) => !scores.has(keyOf(item))),
  ].map(({ kind, class_name }) => ({ kind, class_name }));
  return (
    <Table scrollLabel={t`Re-score ${rescore.number}`} aria-label={t`Re-score ${rescore.number}`}>
      <TableHeader>
        <TableRow>
          <TableHead scope="col" rowSpan={2}>
            <Trans>Class</Trans>
          </TableHead>
          <TableHead scope="colgroup" colSpan={3} className="text-right whitespace-normal">
            {rescore.original_name}
          </TableHead>
          <TableHead scope="colgroup" colSpan={3} className="text-right whitespace-normal">
            {rescore.result_set_name}
          </TableHead>
        </TableRow>
        <TableRow>
          <TableHead scope="col" className="text-right">
            <Trans>Precision</Trans>
          </TableHead>
          <TableHead scope="col" className="text-right">
            <Trans>Recall</Trans>
          </TableHead>
          <TableHead scope="col" className="text-right">
            <Trans>F1</Trans>
          </TableHead>
          <TableHead scope="col" className="text-right">
            <Trans>Precision</Trans>
          </TableHead>
          <TableHead scope="col" className="text-right">
            <Trans>Recall</Trans>
          </TableHead>
          <TableHead scope="col" className="text-right">
            <Trans>F1</Trans>
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((row) => {
          const before = originals.get(keyOf(row));
          const after = scores.get(keyOf(row));
          return (
            <TableRow key={keyOf(row)} data-testid="rescore-row">
              <TableHead scope="row" className="text-body-sm font-medium text-fg">
                {row.class_name} ({row.kind})
              </TableHead>
              <TableCell kind="number">{percent(before?.precision.value)}</TableCell>
              <TableCell kind="number">{percent(before?.sensitivity.value)}</TableCell>
              <TableCell kind="number">{percent(before?.f1)}</TableCell>
              <TableCell kind="number">{percent(after?.precision.value)}</TableCell>
              <TableCell kind="number">{percent(after?.recall.value)}</TableCell>
              <TableCell kind="number">{percent(after?.f1)}</TableCell>
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}

export function RescorePanel({ taskId, projectId }: { taskId: string; projectId: string }) {
  const { t } = useLingui();
  const listed = useListRescores(taskId);
  const rescores = okData(listed.data) ?? [];
  const sets = (okData(useListProjectResultSets(projectId).data) ?? []).filter(
    (set) => set.status === "ready",
  );
  const names = [...new Set(sets.map((set) => set.name))];
  const [name, setName] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const score = useRescoreAgainstFinalLayer();
  const run = () => {
    if (name === null) return;
    setFailed(false);
    score.mutate(
      {
        taskId,
        data: { result_set_ids: sets.filter((set) => set.name === name).map((set) => set.id) },
      },
      {
        onSuccess: (response) => {
          if (response.status === 201) void listed.refetch();
          else setFailed(true);
        },
        onError: () => setFailed(true),
      },
    );
  };
  return (
    <div className="flex flex-col gap-3">
      <p className="m-0 text-body-sm text-fg-dim">
        <Trans>
          Score another model against the signed final layer, with this project's match thresholds.
          Both models are matched by position in the same way, so these numbers can differ from the
          evaluation above, which counts decisions. No new review is needed.
        </Trans>
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <Select value={name ?? ""} onValueChange={setName}>
          <SelectTrigger aria-label={t`Model to score`} className="w-56">
            <SelectValue placeholder={t`Choose a result set`} />
          </SelectTrigger>
          <SelectContent>
            {names.map((entry) => (
              <SelectItem key={entry} value={entry}>
                {entry}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button onClick={run} disabled={name === null} busy={score.isPending}>
          <Trans>Score against final layer</Trans>
        </Button>
      </div>
      {failed ? (
        <InlineError>
          <Trans>
            This model could not be scored. Check that every slide has a ready result set.
          </Trans>
        </InlineError>
      ) : null}
      {failedToLoad(listed) ? (
        <LoadFailed title={<Trans>Earlier scores could not load</Trans>} queries={[listed]} />
      ) : null}
      {rescores.map((rescore) => (
        <section key={rescore.number} className="flex flex-col gap-1">
          <h4 className="m-0 text-body-sm font-medium">
            <Trans>
              Re-score {rescore.number}, {rescore.result_set_name}, IoU {rescore.match_iou},
              distance {rescore.match_distance_um} µm
            </Trans>
          </h4>
          <SideBySide rescore={rescore} />
        </section>
      ))}
    </div>
  );
}
