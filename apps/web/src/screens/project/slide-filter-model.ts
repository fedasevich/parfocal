type FilterableSlide = {
  label: string;
  file: string;
  stain: string;
  folder_name: string | null;
  result_sets: { id: string; name?: string }[];
  reviews: { state: string }[];
};

export type ResultSetChoice = {
  name: string;
  ids: readonly string[];
};

export function resultSetChoices<T extends { id: string }>(
  sets: readonly T[],
  labelOf: (set: T) => string,
): ResultSetChoice[] {
  const grouped = new Map<string, string[]>();
  for (const set of sets) {
    const label = labelOf(set);
    const list = grouped.get(label);
    if (list === undefined) grouped.set(label, [set.id]);
    else list.push(set.id);
  }
  return [...grouped.entries()].map(([name, ids]) => ({ name, ids }));
}

export type SlideFilters = {
  query: string;
  resultSet: string;
  needsReview: boolean;
  noResults: boolean;
};

export const noFilters: SlideFilters = {
  query: "",
  resultSet: "any",
  needsReview: false,
  noResults: false,
};

export const hasOpenReview = (slide: Pick<FilterableSlide, "reviews">) =>
  slide.reviews.some((review) => review.state !== "submitted");

export function matchesFilters(
  slide: FilterableSlide,
  filters: SlideFilters,
  resultSetIds?: ReadonlySet<string>,
): boolean {
  const query = filters.query.trim().toLowerCase();
  if (query) {
    const text = [slide.label, slide.file, slide.stain, slide.folder_name ?? ""]
      .join(" ")
      .toLowerCase();
    if (!text.includes(query)) return false;
  }
  if (filters.resultSet !== "any") {
    const matched = slide.result_sets.some(
      (set) =>
        set.name === filters.resultSet ||
        (resultSetIds !== undefined ? resultSetIds.has(set.id) : set.id === filters.resultSet),
    );
    if (!matched) return false;
  }
  if (filters.needsReview && !hasOpenReview(slide)) return false;
  if (filters.noResults && slide.result_sets.length > 0) return false;
  return true;
}

export const isFiltering = (filters: SlideFilters) =>
  filters.query.trim() !== "" ||
  filters.resultSet !== "any" ||
  filters.needsReview ||
  filters.noResults;

export type NoMatch =
  | { kind: "query"; query: string }
  | { kind: "needs-review" }
  | { kind: "no-results" }
  | { kind: "result-set"; name: string }
  | { kind: "several" };

export function noMatchOf(filters: SlideFilters, setName?: string): NoMatch {
  const query = filters.query.trim();
  const picked = [
    query !== "",
    filters.resultSet !== "any",
    filters.needsReview,
    filters.noResults,
  ].filter(Boolean).length;
  if (picked !== 1) return { kind: "several" };
  if (query !== "") return { kind: "query", query };
  if (filters.needsReview) return { kind: "needs-review" };
  if (filters.noResults) return { kind: "no-results" };
  return { kind: "result-set", name: setName ?? filters.resultSet };
}
