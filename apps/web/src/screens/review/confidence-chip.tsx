import { Trans, useLingui } from "@lingui/react/macro";
import { CertaintyBar } from "@parfocal/ui/components/ai-call";
import type { ConfidenceChip } from "./ai-wording.ts";

export function ConfidenceByColour({ chip }: { chip: ConfidenceChip | null | undefined }) {
  const { t } = useLingui();
  if (chip?.form !== "color") return null;
  return (
    <span
      data-slot="confidence-chip"
      data-form="color"
      data-band={chip.band}
      role="img"
      aria-label={t`Confidence by colour: ${chip.text}`}
      title={t`Confidence by colour: ${chip.text}`}
      className="inline-flex w-fit items-center gap-2 text-caption text-fg-dim"
    >
      <CertaintyBar band={chip.band} />
      <Trans>Confidence</Trans>
    </span>
  );
}
