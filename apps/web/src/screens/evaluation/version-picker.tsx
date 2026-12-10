import { Trans, useLingui } from "@lingui/react/macro";
import type { EvaluationVersionEntry } from "@parfocal/api-client";
import { Banner } from "@parfocal/ui/components/banner";
import { Button } from "@parfocal/ui/components/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@parfocal/ui/components/select";

const shortDay = (iso: string) =>
  new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short" });

export function VersionPicker({
  versions,
  shown,
  onPick,
}: {
  versions: EvaluationVersionEntry[];
  shown: number;
  onPick: (version: number) => void;
}) {
  const { t } = useLingui();
  const labelOf = (entry: EvaluationVersionEntry) =>
    entry.signed_at
      ? t`Version ${entry.version}, signed ${shortDay(entry.signed_at)}${entry.latest ? ", latest" : ""}`
      : t`Version ${entry.version}`;
  const current = versions.find((entry) => entry.version === shown);
  return (
    <Select value={String(shown)} onValueChange={(value) => onPick(Number(value))}>
      <SelectTrigger aria-label={t`Evaluation version`} className="w-64">
        <SelectValue>{current ? labelOf(current) : t`Version ${shown}`}</SelectValue>
      </SelectTrigger>
      <SelectContent>
        {versions.map((entry) => (
          <SelectItem key={entry.version} value={String(entry.version)}>
            {labelOf(entry)}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

export function EarlierVersionBanner({
  shown,
  latest,
  onBack,
}: {
  shown: number;
  latest: number;
  onBack: () => void;
}) {
  return (
    <Banner inline tone="info" className="items-center">
      <span className="flex flex-wrap items-center gap-3">
        <span>
          <Trans>
            You are looking at version {shown}, as it was signed. The numbers, signature and changes
            are the ones stored then. Version {latest} is the latest.
          </Trans>
        </span>
        <Button size="sm" onClick={onBack}>
          <Trans>Back to version {latest}</Trans>
        </Button>
      </span>
    </Banner>
  );
}
