const headLimit = 2_000_000;

const styleSelector = 'link[rel="stylesheet"], style';

const safeStyle = (css: string) => css.replace(/<\/style/gi, "");

const hrefOf = (element: Element) => (element as HTMLLinkElement).href.replace(/"/g, "%22");

function sheetText(element: Element): string | undefined {
  try {
    const sheet = (element as HTMLLinkElement).sheet;
    if (sheet === null || sheet === undefined) return undefined;
    return Array.from(sheet.cssRules, (rule) => rule.cssText).join("\n");
  } catch {
    return undefined;
  }
}

function partOf(element: Element): string {
  if (element.tagName !== "LINK") return `<style>${safeStyle(element.textContent ?? "")}</style>`;
  const css = sheetText(element);
  return css === undefined
    ? `<link rel="stylesheet" href="${hrefOf(element)}">`
    : `<style data-href="${hrefOf(element)}">${safeStyle(css)}</style>`;
}

export function captureHead(doc: Document): string[] {
  const parts: string[] = [];
  let size = 0;
  for (const element of Array.from(doc.head.querySelectorAll(styleSelector))) {
    const html = partOf(element);
    size += html.length;
    if (size > headLimit) break;
    parts.push(html);
  }
  return parts;
}

export function headKey(doc: Document): string {
  return Array.from(doc.head.querySelectorAll(styleSelector), (element) =>
    element.tagName === "LINK"
      ? `${hrefOf(element)}:${(element as HTMLLinkElement).sheet ? 1 : 0}`
      : `style:${element.textContent?.length ?? 0}`,
  ).join("|");
}

export function ownStyles(doc: Document): Map<string, string> {
  const styles = new Map<string, string>();
  for (const element of Array.from(doc.head.querySelectorAll('link[rel="stylesheet"]'))) {
    const css = sheetText(element);
    if (css !== undefined) styles.set((element as HTMLLinkElement).href, css);
  }
  return styles;
}
