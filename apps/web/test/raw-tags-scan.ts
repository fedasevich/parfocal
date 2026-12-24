import { parseSync } from "oxc-parser";

export const rawTags = ["button", "input", "select", "table", "textarea"] as const;

export type RawTag = (typeof rawTags)[number];

export type TagCounts = Partial<Record<RawTag, number>>;

const isRawTag = (name: string): name is RawTag => (rawTags as readonly string[]).includes(name);

export function countRawTags(source: string, path: string): TagCounts {
  const counts: TagCounts = {};
  const walk = (node: unknown) => {
    if (Array.isArray(node)) {
      for (const item of node) walk(item);
      return;
    }
    if (typeof node !== "object" || node === null) return;
    const { type, name } = node as { type?: string; name?: { type?: string; name?: string } };
    if (type === "JSXOpeningElement" && name?.type === "JSXIdentifier" && name.name !== undefined) {
      if (isRawTag(name.name)) counts[name.name] = (counts[name.name] ?? 0) + 1;
    }
    for (const value of Object.values(node)) walk(value);
  };
  walk(parseSync(path, source).program);
  return counts;
}
