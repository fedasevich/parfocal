export const looseSlideFolder = "~";

export type ObjectIdParts = {
  project: string;
  folder: string | null | undefined;
  slide: string;
  object: string;
};

export type ClipboardWriter = { writeText: (text: string) => Promise<void> };

export function asciiObjectId(shown: string): string {
  return shown.replaceAll("·", ".").replaceAll("⁺", "+");
}

export const foldedObjectId = (id: string) => asciiObjectId(id).toUpperCase();

export const sameObjectId = (a: string, b: string) => foldedObjectId(a) === foldedObjectId(b);

export function shownObjectId(ascii: string): string {
  return ascii.replaceAll(".", "·").replaceAll("+", "⁺");
}

export function objectIdPath({ project, folder, slide, object }: ObjectIdParts): string {
  const folderSegment =
    folder === null || folder === undefined || folder === ""
      ? looseSlideFolder
      : encodeURIComponent(folder);
  return [
    encodeURIComponent(project),
    folderSegment,
    encodeURIComponent(slide),
    asciiObjectId(object),
  ].join("/");
}

export async function copyObjectId(
  text: string,
  clipboard: ClipboardWriter | undefined,
): Promise<boolean> {
  if (clipboard === undefined) return false;
  try {
    await clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}
