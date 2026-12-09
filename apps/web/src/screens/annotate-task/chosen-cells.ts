export type ChosenSlide = {
  readonly id: string;
  readonly results: readonly { readonly id: string }[];
};

export type SetCells = {
  readonly id: string;
  readonly slide_id: string;
  readonly cell_count: number;
};

export function chosenSetOf(slide: ChosenSlide | undefined): string | undefined {
  return slide?.results[0]?.id;
}

export function cellsOfChosenSets(
  slides: readonly ChosenSlide[],
  sets: readonly SetCells[],
  pickedSlideIds: readonly string[],
): number {
  const chosen = new Set(
    pickedSlideIds.flatMap((id) => {
      const setId = chosenSetOf(slides.find((slide) => slide.id === id));
      return setId === undefined ? [] : [setId];
    }),
  );
  return sets.filter((set) => chosen.has(set.id)).reduce((total, set) => total + set.cell_count, 0);
}
