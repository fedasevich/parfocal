import type { ReviewObject } from "@parfocal/api-client";
import type { WordingSetting } from "@parfocal/ui/lib/confidence-words";
import { confidenceChip, confidenceOfWording, sureText } from "../review/ai-wording.ts";

export const sampleObject = {
  object: "T1",
  kind: "region",
  class_name: "Tumor",
  score: 0.72,
} as ReviewObject;

export function wordingExample(setting: WordingSetting): string {
  const confidence = confidenceOfWording[setting];
  const said = `The AI says T1 is tumor${sureText(sampleObject, confidence)}.`;
  if (setting === "colour") {
    const chip = confidenceChip(sampleObject, confidence);
    return `${said} A coloured mark shows it is ${chip?.text}.`;
  }
  if (setting === "words" || setting === "frequency") {
    return `${said} No model is calibrated yet, so this reads as a number.`;
  }
  return said;
}
