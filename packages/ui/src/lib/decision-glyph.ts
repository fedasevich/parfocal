import type { CountsAs } from "@parfocal/ui/lib/decision-answers";

type DecisionGlyph = "check" | "cross" | "question";

const decisionGlyph: Record<CountsAs, DecisionGlyph> = {
  agree: "check",
  disagree: "cross",
  unsure: "question",
};

export { type DecisionGlyph, decisionGlyph };
