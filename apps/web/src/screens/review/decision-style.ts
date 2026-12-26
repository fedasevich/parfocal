import type { ReviewDecision, ReviewObject } from "@parfocal/api-client";
import type { AiCertainty } from "@parfocal/ui/lib/ai-call";
import {
  answersFor,
  type DecisionAnswer,
  type ProjectClass,
} from "@parfocal/ui/lib/decision-answers";
import { formatMillimetres } from "../../measure/length-units.ts";
import { confidenceChip, type ReviewConfidence } from "./ai-wording.ts";
import { type Count, countOf, countsAs, type ReviewStyle } from "./decision-mapping.ts";

export * from "./decision-mapping.ts";

export const showsClaim = (style: ReviewStyle) => !style.claimHidden;

export const asksAboutClaim = (style: ReviewStyle) =>
  showsClaim(style) && (style.kind === "agree" || style.kind === "certainty");

export function answersOf(
  style: ReviewStyle,
  classes: ProjectClass[],
  object: Pick<ReviewObject, "class_name"> | undefined,
): DecisionAnswer[] {
  return answersFor(style.kind, classes, object?.class_name, {
    agreeFrom: style.agreeFrom,
    disagreeTo: style.disagreeTo,
  });
}

export function answerCount(
  style: ReviewStyle,
  classes: ProjectClass[],
  object: Pick<ReviewObject, "class_name"> | undefined,
  raw: string,
): Count | undefined {
  const option = answersOf(style, classes, object).find((entry) => entry.raw === raw);
  if (option === undefined) return undefined;
  return style.claimHidden
    ? countsAs(style, raw, object)
    : (option.countsAs ?? countsAs(style, raw, object));
}

export function rawLabel(style: ReviewStyle, raw: string, classes: ProjectClass[]): string {
  const answer = answersFor(style.kind, classes).find((item) => item.raw === raw);
  if (answer === undefined) return "";
  return style.kind === "certainty" ? `${answer.raw} · ${answer.label}` : answer.label;
}

export const countWord: Record<Count, string> = {
  agree: "Agree",
  disagree: "Disagree",
  unsure: "Not sure",
  answered: "Answered",
};

const anA = (word: string) => (/^[aeiou]/i.test(word) ? "an" : "a");

export type CardText = {
  hiddenNote: string | null;
  drawnBy: string | null;
  question: string;
  claim: AiClaim | null;
};

export type AiClaim = {
  className: string;
  certainty: AiCertainty | null;
  other: string | null;
};

export function aiClaimOf(
  ai: { class_name: string; score?: number | null; other_class?: string | null },
  confidence: ReviewConfidence,
): AiClaim {
  return {
    className: ai.class_name,
    certainty:
      ai.score == null
        ? null
        : confidenceChip({ class_name: ai.class_name, score: ai.score }, confidence),
    other: confidence === "hidden" ? null : (ai.other_class ?? null),
  };
}

export const objectSize = (object: Pick<ReviewObject, "size_mm">) =>
  object.size_mm == null ? null : formatMillimetres(object.size_mm).replace(/\.0 µm$/, " µm");

const toolWords: Record<NonNullable<ReviewObject["tool"]>, string> = {
  hand: "by hand",
  "smart-select": "with Smart select",
};

export function drawnByText(
  objects: readonly Pick<ReviewObject, "drawn" | "drawn_by_user_id" | "tool">[],
  nameOf: (userId: string) => string | undefined,
): string {
  const lines = new Set(
    objects
      .filter((item) => item.drawn)
      .map((item) => {
        const who = (item.drawn_by_user_id && nameOf(item.drawn_by_user_id)) || "A person";
        return item.tool ? `${who} ${toolWords[item.tool]}` : who;
      }),
  );
  return [...lines].join(", ") || "A person";
}

export const scoreShown = (item: Pick<ReviewObject, "drawn">, showScore: boolean) =>
  showScore && !item.drawn;

export const shownCode = (object: Pick<ReviewObject, "object" | "drawn">) =>
  object.drawn ? `${object.object}⁺` : object.object;

const plainText = (question: string): CardText => ({
  hiddenNote: null,
  drawnBy: null,
  question,
  claim: null,
});

function drawnCardText(style: ReviewStyle, object: ReviewObject): CardText {
  const code = shownCode(object);
  const how = object.tool ? ` ${toolWords[object.tool]}` : "";
  const cls = object.class_name.toLowerCase();
  if (style.kind === "agree") {
    return plainText(
      cls ? `A person drew ${code}${how} as ${cls}.` : `A person drew ${code}${how}.`,
    );
  }
  const drawnBy = `Drawn${how}`;
  if (style.kind === "certainty") {
    return {
      ...plainText(
        cls ? `How sure are you that ${code} is ${cls}?` : `How sure are you of ${code}?`,
      ),
      drawnBy,
    };
  }
  if (style.kind === "yesno") {
    return { ...plainText(style.question ?? "Is this tumor?"), drawnBy };
  }
  return { ...plainText(`What is ${code}?`), drawnBy };
}

export function cardText(
  style: ReviewStyle,
  object: ReviewObject,
  confidence: ReviewConfidence,
): CardText {
  if (object.drawn) return drawnCardText(style, object);
  const claim = style.claimHidden ? null : aiClaimOf(object, confidence);
  const cls = object.class_name.toLowerCase();
  const cell = object.kind === "cell";
  if (style.claimHidden && (style.kind === "certainty" || style.kind === "agree")) {
    return {
      ...plainText(`What the AI says about ${object.object} is hidden.`),
      hiddenNote: "Another task asks you about this slide first. Submit the slide there",
    };
  }
  if (style.kind === "certainty" || style.kind === "agree") {
    const asks = style.kind === "agree" ? "Do you agree that" : "How sure are you that";
    const what = cell ? `this is ${anA(cls)} ${cls} cell` : `${object.object} is ${cls}`;
    return {
      ...plainText(`${asks} ${what}?`),
      claim: aiClaimOf(cell ? object : { ...object, other_class: null }, confidence),
    };
  }
  if (style.kind === "yesno") {
    return {
      ...plainText(style.question ?? "Is this tumor?"),
      claim,
      hiddenNote: style.claimHidden ? "The AI's claim is hidden until you submit" : null,
    };
  }
  return {
    ...plainText(cell ? "What is this cell?" : `What is ${object.object}?`),
    claim,
    hiddenNote: style.claimHidden ? "The AI's class is hidden until you submit" : null,
  };
}

export const unsureReasons = [
  "Need a deeper level",
  "Need IHC",
  "Border unclear",
  "Out of focus",
  "Need a second look",
];

export const reasonText: Record<string, string> = {
  not_class: "Not tumor",
  boundary_off: "Boundary is off",
  two_regions: "Two regions, not one",
  artefact: "Artefact or fold",
  not_a_cell: "Not a cell",
  wrong_class: "It is an immune cell",
  need_deeper_level: "Need a deeper level",
  need_ihc: "Need IHC",
  border_unclear: "Border unclear",
  out_of_focus: "Out of focus",
  need_second_look: "Need a second look",
};

export const countIn = (
  decisions: ReadonlyMap<string, Pick<ReviewDecision, "value">>,
  pending: ReadonlyMap<string, Count>,
  object: string | null,
): Count | undefined => {
  if (object === null) return undefined;
  const saved = decisions.get(object);
  return pending.get(object) ?? (saved && countOf(saved));
};

export const savedCountIn = (
  decisions: ReadonlyMap<string, Pick<ReviewDecision, "value">>,
  object: string,
) => countIn(decisions, new Map(), object);
