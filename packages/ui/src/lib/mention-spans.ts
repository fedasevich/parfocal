export type MentionSpan = { text: string; mention: boolean };

const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export function mentionSpans(text: string, names: readonly string[]): MentionSpan[] {
  const known = [...new Set(names.map((name) => name.trim()).filter((name) => name !== ""))].sort(
    (a, b) => b.length - a.length,
  );
  if (known.length === 0 || text === "") return text === "" ? [] : [{ text, mention: false }];
  const pattern = new RegExp(`@(?:${known.map(escaped).join("|")})(?![\\p{L}\\p{N}])`, "gu");
  const spans: MentionSpan[] = [];
  let from = 0;
  for (const found of text.matchAll(pattern)) {
    const at = found.index;
    if (at > from) spans.push({ text: text.slice(from, at), mention: false });
    spans.push({ text: found[0], mention: true });
    from = at + found[0].length;
  }
  if (from < text.length) spans.push({ text: text.slice(from), mention: false });
  return spans;
}
