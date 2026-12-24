import { AiCall } from "@parfocal/ui/components/ai-call";
import type { ProjectClass } from "@parfocal/ui/lib/decision-answers";
import { useDisplayDefaults } from "../../shell/display-defaults.ts";
import { typeColour } from "./current-type.ts";
import type { AiClaim, CardText } from "./decision-style.ts";

export function AiClaimText({
  claim,
  classes,
}: {
  claim: AiClaim;
  classes: readonly ProjectClass[];
}) {
  const { classPalette } = useDisplayDefaults();
  return (
    <AiCall
      parts={claim}
      colour={typeColour(claim.className, classes, classPalette)}
      band={claim.band}
      share={claim.share}
    />
  );
}

export function CardLine({
  text,
  line,
  classes,
}: {
  text: Pick<CardText, "above" | "question" | "claim">;
  line: "above" | "question";
  classes: readonly ProjectClass[];
}) {
  const { claim } = text;
  if (claim?.line !== line) return text[line];
  return <AiClaimText claim={claim} classes={classes} />;
}
