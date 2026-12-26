import { Trans } from "@lingui/react/macro";
import type { ReviewObject } from "@parfocal/api-client";
import { AiAnswer, TypeBadge } from "@parfocal/ui/components/ai-call";
import type { ProjectClass } from "@parfocal/ui/lib/decision-answers";
import { useDisplayDefaults } from "../../shell/display-defaults.ts";
import { typeColour } from "./current-type.ts";
import { type AiClaim, objectSize, shownCode } from "./decision-style.ts";

export function AiClaimAnswer({
  claim,
  classes,
  className,
}: {
  claim: AiClaim;
  classes: readonly ProjectClass[];
  className?: string | undefined;
}) {
  const { classPalette } = useDisplayDefaults();
  return (
    <AiAnswer
      type={claim.className}
      colour={typeColour(claim.className, classes, classPalette)}
      certainty={claim.certainty}
      other={claim.other}
      className={className}
    />
  );
}

export function ClassBadge({ name, classes }: { name: string; classes: readonly ProjectClass[] }) {
  const { classPalette } = useDisplayDefaults();
  return <TypeBadge colour={typeColour(name, classes, classPalette)}>{name}</TypeBadge>;
}

export function ObjectSize({ object }: { object: Pick<ReviewObject, "kind" | "size_mm"> }) {
  if (object.kind === "cell") return <Trans>A cell in the sample</Trans>;
  const size = objectSize(object);
  return size === null ? null : <Trans>{size} across</Trans>;
}

export function ObjectFacts({
  object,
}: {
  object: Pick<ReviewObject, "object" | "drawn" | "kind" | "size_mm">;
}) {
  const code = <b className="font-semibold text-fg">{shownCode(object)}</b>;
  const size = objectSize(object);
  if (object.kind === "cell") return <Trans>{code}, a cell in the sample</Trans>;
  if (size === null) return null;
  return (
    <Trans>
      {code}, {size} across
    </Trans>
  );
}
