import { Trans, useLingui } from "@lingui/react/macro";
import {
  getGetTaskReportLayoutQueryKey,
  getGetTaskReportLayoutQueryOptions,
  type TaskReportLayout,
  useSetTaskReportLayout,
} from "@parfocal/api-client";
import { Button } from "@parfocal/ui/components/button";
import { Input } from "@parfocal/ui/components/input";
import { Slider } from "@parfocal/ui/components/slider";
import { FoldingZone } from "@parfocal/ui/components/zone";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { problemTitle } from "../admin/template-model.ts";
import { cutoffText, withCutoff } from "./ai-scores.ts";

function CutoffField({ value, onPick }: { value: number; onPick: (value: number) => void }) {
  const { t } = useLingui();
  const [typed, setTyped] = useState<string | null>(null);
  const take = () => {
    const found = Number((typed ?? "").replace(",", "."));
    setTyped(null);
    if (typed?.trim() && Number.isFinite(found) && found >= 0 && found <= 1)
      onPick(Math.round(found * 100) / 100);
  };
  return (
    <Input
      inputMode="decimal"
      aria-label={t`Lowest AI score to keep`}
      className="w-16 text-right tabular-nums"
      value={typed ?? cutoffText(value)}
      onChange={(event) => setTyped(event.target.value)}
      onBlur={take}
      onKeyDown={(event) => {
        if (event.key === "Enter") take();
        if (event.key === "Escape") setTyped(null);
      }}
    />
  );
}

export function CutoffZone({
  taskId,
  layout,
  shown,
  cutoff,
  signed,
  onCutoff,
  onAdded,
  notify,
}: {
  taskId: string;
  layout: TaskReportLayout;
  shown: boolean;
  cutoff: number;
  signed: boolean;
  onCutoff: (cutoff: number) => void;
  onAdded: (blocks: TaskReportLayout["blocks"]) => void;
  notify: (message: string) => void;
}) {
  const { t } = useLingui();
  const queryClient = useQueryClient();
  const save = useSetTaskReportLayout();
  if (signed && !shown) return null;
  const store = (next: number | null, after?: (blocks: TaskReportLayout["blocks"]) => void) => {
    const { queryKey } = getGetTaskReportLayoutQueryOptions(taskId);
    const held = queryClient.getQueryData(queryKey);
    const current = held?.status === 200 ? held.data : layout;
    const blocks = withCutoff(current.blocks, t`How far to trust the AI's score`, next);
    save.mutate(
      { taskId, data: { blocks, ...(current.format ? { format: current.format } : {}) } },
      {
        onSuccess: (response) => {
          if (response.status >= 300) {
            notify(problemTitle(response.data));
            return;
          }
          queryClient.setQueryData(queryKey, response);
          void queryClient.invalidateQueries({ queryKey: getGetTaskReportLayoutQueryKey(taskId) });
          after?.(blocks);
        },
        onError: () => notify(t`The cutoff could not be saved. Try again.`),
      },
    );
  };
  const pick = (next: number) => {
    onCutoff(next);
    store(next);
  };
  const lowest = cutoffText(cutoff);
  return (
    <div className="sticky top-3">
      <FoldingZone
        title={t`AI score`}
        summary={shown ? t`Keep ${lowest} or higher` : ""}
        defaultOpen
      >
        {signed ? (
          <span className="text-body-sm text-fg-dim">
            <Trans>This version is signed, so its cutoff stays as it is.</Trans>
          </span>
        ) : shown ? (
          <>
            <span className="text-body-sm text-fg-dim">
              <Trans>Keep only what the AI scores this high or higher.</Trans>
            </span>
            <div className="flex items-center gap-3">
              <Slider
                min={0}
                max={1}
                step={0.01}
                value={[cutoff]}
                getAriaLabel={() => t`Lowest AI score to keep`}
                onValueChange={(next: number | readonly number[]) =>
                  onCutoff(typeof next === "number" ? next : (next[0] ?? cutoff))
                }
                onValueCommitted={(next: number | readonly number[]) =>
                  store(typeof next === "number" ? next : (next[0] ?? cutoff))
                }
              />
              <CutoffField value={cutoff} onPick={pick} />
            </div>
          </>
        ) : (
          <>
            <span className="text-body-sm text-fg-dim">
              <Trans>
                See how often the AI is right at each score, and what a cutoff would lose.
              </Trans>
            </span>
            <Button busy={save.isPending} onClick={() => store(null, onAdded)}>
              <Trans>Add it to the report</Trans>
            </Button>
          </>
        )}
      </FoldingZone>
    </div>
  );
}
