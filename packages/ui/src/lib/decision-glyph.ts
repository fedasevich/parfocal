import type { CountsAs } from "@parfocal/ui/lib/decision-answers";

type DecisionGlyph = "check" | "cross" | "question";

const decisionGlyph: Record<CountsAs | "answered", DecisionGlyph> = {
  agree: "check",
  disagree: "cross",
  unsure: "question",
  answered: "check",
};

export { type DecisionGlyph, decisionGlyph };
