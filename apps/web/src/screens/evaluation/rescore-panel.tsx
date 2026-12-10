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
import { useState } from "react";
import { okData } from "../placeholder.tsx";

const percent = (value: number | null | undefined) =>
  value === null || value === undefined ? "n/a" : `${(value * 100).toFixed(1)}%`;

const keyOf = (item: { kind: string; class_name: string }) => `${item.kind}/${item.class_name}`;

function SideBySide({ rescore }: { rescore: Rescore }) {
  const { t } = useLingui();
  const originals = new Map<string, ClassMetrics>(
    rescore.original.map((item) => [keyOf(item), item]),
  );
  const rows: RescoreClass[] = rescore.scores;
  return (
    <table
      className="w-full border-collapse text-body-sm"
      aria-label={t`Re-score ${rescore.number}`}
    >
      <thead>
        <tr className="text-left text-fg-dim">
          <th scope="col" className="py-1 pr-2" rowSpan={2}>
            <Trans>Class</Trans>
          </th>
          <th scope="colgroup" colSpan={3} className="pr-2">
            {rescore.original_name}
          </th>
          <th scope="colgroup" colSpan={3}>
            {rescore.result_set_name}
          </th>
        </tr>
        <tr className="text-left text-fg-dim">
          <th scope="col">
            <Trans>Precision</Trans>
          </th>
          <th scope="col">
            <Trans>Recall</Trans>
          </th>
          <th scope="col" className="pr-2">
            <Trans>F1</Trans>
          </th>
          <th scope="col">
            <Trans>Precision</Trans>
          </th>
          <th scope="col">
            <Trans>Recall</Trans>
          </th>
          <th scope="col">
            <Trans>F1</Trans>
          </th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => {
          const before = originals.get(keyOf(row));
          return (
            <tr key={keyOf(row)} data-testid="rescore-row">
              <th scope="row" className="py-1 pr-2 text-left font-medium">
                {row.class_name} ({row.kind})
              </th>
              <td>{percent(before?.precision.value)}</td>
              <td>{percent(before?.sensitivity.value)}</td>
              <td className="pr-2">{percent(before?.f1)}</td>
              <td>{percent(row.precision.value)}</td>
              <td>{percent(row.recall.value)}</td>
              <td>{percent(row.f1)}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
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
          No new review is needed.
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
