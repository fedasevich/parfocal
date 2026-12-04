import { otherSetOf } from "../../viewer/result-set-state.ts";

export type CompareChoice =
  | { readonly kind: "slide"; readonly slideId: string; readonly setId: string | undefined }
  | { readonly kind: "later" };

const later = "later";
const noSet = "none";

export const compareChoiceValue = (choice: CompareChoice): string =>
  choice.kind === "later" ? later : `slide|${choice.slideId}|${choice.setId ?? noSet}`;

export function compareChoiceOf(value: string): CompareChoice | null {
  if (value === later) return { kind: "later" };
  const [kind, slideId, setId, ...rest] = value.split("|");
  if (kind !== "slide" || !slideId || !setId || rest.length > 0) return null;
  return { kind: "slide", slideId, setId: setId === noSet ? undefined : setId };
}

type SetLike = Parameters<typeof otherSetOf>[0][number];

export function firstCompareChoice(
  slideId: string,
  setId: string,
  sets: readonly SetLike[],
  caseSlideIds: readonly string[],
): CompareChoice {
  const other = otherSetOf(sets, setId);
  if (other !== undefined) return { kind: "slide", slideId, setId: other };
  const next = caseSlideIds.find((id) => id !== slideId);
  return next === undefined
    ? { kind: "later" }
    : { kind: "slide", slideId: next, setId: undefined };
}

export function compareTarget(
  setId: string,
  choice: CompareChoice,
): { setId: string; withSlideId: string | undefined; withSetId: string | undefined } {
  if (choice.kind === "later") return { setId, withSlideId: undefined, withSetId: undefined };
  return { setId, withSlideId: choice.slideId, withSetId: choice.setId };
}

export function caseSlidesOf<
  Slide extends { readonly id: string; readonly folder_name: string | null },
>(slides: readonly Slide[], slide: Slide): readonly Slide[] {
  if (slide.folder_name === null) return [];
  return slides.filter((other) => other.id !== slide.id && other.folder_name === slide.folder_name);
}
