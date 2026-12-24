import type { ReviewObject } from "@parfocal/api-client";
import { type AiCallParts, aiCallText } from "@parfocal/ui/lib/ai-call";
import { bandOf, type ConfidenceBand } from "@parfocal/ui/lib/confidence-words";
import {
  answersFor,
  type DecisionAnswer,
  type ProjectClass,
} from "@parfocal/ui/lib/decision-answers";
import { formatMillimetres } from "../../measure/length-units.ts";
import {
  type ConfidenceChip,
  confidenceChip,
  type ReviewConfidence,
  sureText,
} from "./ai-wording.ts";
import { type Count, countsAs, type ReviewStyle } from "./decision-mapping.ts";

export * from "./decision-mapping.ts";

export const showsClaim = (style: ReviewStyle) =>
  style.kind === "agree" || style.kind === "certainty";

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
  return option.countsAs ?? countsAs(style, raw, object);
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
};

const anA = (word: string) => (/^[aeiou]/i.test(word) ? "an" : "a");

export type CardText = {
  hiddenNote: string | null;
  above: string | null;
  question: string;
  context: string | null;
  chip: ConfidenceChip | null;
  claim?: AiClaim | undefined;
};

export type AiClaim = AiCallParts & {
  line: "above" | "question";
  className: string;
  band: ConfidenceBand;
  share: number | undefined;
};

export function aiClaimOf(
  object: Pick<ReviewObject, "class_name" | "score">,
  line: AiClaim["line"],
  parts: AiCallParts,
): AiClaim {
  return {
    ...parts,
    line,
    className: object.class_name,
    band: bandOf(object.score),
    share: /\d%/.test(parts.sure) ? object.score : undefined,
  };
}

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

function drawnCardText(style: ReviewStyle, object: ReviewObject): CardText {
  const code = shownCode(object);
  const how = object.tool ? ` ${toolWords[object.tool]}` : "";
  const cls = object.class_name.toLowerCase();
  const size = object.size_mm === null ? null : `${formatMillimetres(object.size_mm)} across`;
  if (style.kind === "certainty") {
    return {
      hiddenNote: null,
      above: `Drawn${how}${size ? ` · ${size}` : ""}`,
      question: cls ? `How sure are you that ${code} is ${cls}?` : `How sure are you of ${code}?`,
      context: null,
      chip: null,
    };
  }
  if (style.kind === "agree") {
    return {
      hiddenNote: null,
      above: null,
      question: cls ? `A person drew ${code}${how} as ${cls}.` : `A person drew ${code}${how}.`,
      context: size,
      chip: null,
    };
  }
  if (style.kind === "yesno") {
    return {
      hiddenNote: null,
      above: `Drawn${how}`,
      question: style.question ?? "Is this tumor?",
      context: null,
      chip: null,
    };
  }
  return {
    hiddenNote: null,
    above: `Drawn${how}`,
    question: `What is ${code}?`,
    context: null,
    chip: null,
  };
}

export function cardText(
  style: ReviewStyle,
  object: ReviewObject,
  confidence: ReviewConfidence,
): CardText {
  if (object.drawn) return drawnCardText(style, object);
  const cls = object.class_name.toLowerCase();
  const cell = object.kind === "cell";
  const sure = sureText(object, confidence).replace(/^, /, "");
  const size = object.size_mm === null ? null : `${formatMillimetres(object.size_mm)} across`;
  const other =
    cell && object.other_class && confidence !== "hidden"
      ? `It could be ${object.other_class.toLowerCase()}.`
      : null;
  const context = cell ? other : size;
  const chip =
    style.kind === "certainty" || style.kind === "agree"
      ? confidenceChip(object, confidence)
      : null;
  if (style.kind === "certainty") {
    const claim = aiClaimOf(object, "above", {
      before: "",
      type: object.class_name,
      after: cell ? " cell" : "",
      sure,
      end: cell ? `.${other ? ` ${other}` : ""}` : ` · ${size ?? ""}`,
    });
    return {
      hiddenNote: null,
      above: aiCallText(claim),
      claim,
      question: cell
        ? `How sure are you that this is ${anA(cls)} ${cls} cell?`
        : `How sure are you that ${object.object} is ${cls}?`,
      context: null,
      chip,
    };
  }
  if (style.kind === "agree") {
    const claim = aiClaimOf(object, "question", {
      before: cell ? `The AI says this is ${anA(cls)} ` : `The AI says ${object.object} is `,
      type: cls,
      after: cell ? " cell" : "",
      sure,
      end: ".",
    });
    return {
      hiddenNote: null,
      above: null,
      question: aiCallText(claim),
      claim,
      context: confidence === "color" ? `Confidence as a color · ${context ?? ""}` : context,
      chip,
    };
  }
  if (style.kind === "yesno") {
    return {
      hiddenNote: "The AI's claim is hidden in this task",
      above: null,
      question: style.question ?? "Is this tumor?",
      context: null,
      chip: null,
    };
  }
  return {
    hiddenNote: "The AI's class is hidden in this task",
    above: null,
    question: cell ? "What is this cell?" : `What is ${object.object}?`,
    context: null,
    chip: null,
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
