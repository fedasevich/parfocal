import { useLingui } from "@lingui/react/macro";
import { getListAiModelsQueryKey, setLabModelEstimate } from "@parfocal/api-client";
import { Input } from "@parfocal/ui/components/input";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import type { Notify } from "./common.tsx";

export function estimateOf(text: string): number | null | undefined {
  const trimmed = text.trim().replace(/^\$/, "");
  if (trimmed === "") return null;
  const value = Number(trimmed);
  return Number.isFinite(value) && value >= 0 && value <= 1000 ? value : undefined;
}

export function LabEstimateField({
  modelId,
  name,
  saved,
  notify,
}: {
  modelId: string;
  name: string;
  saved: number | null | undefined;
  notify: Notify;
}) {
  const { t } = useLingui();
  const queryClient = useQueryClient();
  const start = saved === null || saved === undefined ? "" : saved.toFixed(2);
  const [text, setText] = useState(start);
  const save = async () => {
    const value = estimateOf(text);
    if (value === undefined) {
      notify(t`Write the estimate in dollars per slide, from 0 to 1000`);
      setText(start);
      return;
    }
    if (value === (saved ?? null)) return;
    try {
      await setLabModelEstimate(modelId, { usd_per_slide: value });
    } catch {
      setText(start);
      notify(t`The estimate for ${name} was not saved. Try again.`);
      return;
    }
    await queryClient.invalidateQueries({ queryKey: getListAiModelsQueryKey() });
    notify(
      value === null
        ? t`${name} has no cost estimate`
        : t`${name} is estimated at $${value.toFixed(2)} a slide, kept out of Parfocal totals`,
    );
  };
  return (
    <Input
      aria-label={t`Estimated cost per slide for ${name}, in dollars`}
      placeholder={t`$ per slide`}
      inputMode="decimal"
      value={text}
      onChange={(event) => setText(event.target.value)}
      onBlur={() => void save()}
      onKeyDown={(event) => {
        if (event.key === "Enter") event.currentTarget.blur();
      }}
      className="h-7 w-36 min-w-36 text-right font-mono"
    />
  );
}
