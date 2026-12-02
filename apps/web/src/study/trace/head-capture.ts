const headLimit = 400_000;

export function captureHead(doc: Document): string[] {
  const parts: string[] = [];
  let size = 0;
  for (const element of Array.from(doc.head.querySelectorAll('link[rel="stylesheet"], style'))) {
    const html =
      element.tagName === "LINK"
        ? `<link rel="stylesheet" href="${(element as HTMLLinkElement).href.replace(/"/g, "%22")}">`
        : `<style>${(element.textContent ?? "").replace(/<\/style/gi, "")}</style>`;
    size += html.length;
    if (size > headLimit) break;
    parts.push(html);
  }
  return parts;
}
