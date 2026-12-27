export async function saveInParts<Item>(
  items: readonly Item[],
  size: number,
  save: (part: readonly Item[]) => Promise<readonly Item[]>,
): Promise<Item[]> {
  const before: (readonly Item[])[] = [];
  try {
    for (let from = 0; from < items.length; from += size)
      before.push(await save(items.slice(from, from + size)));
  } catch (error) {
    for (const part of before.reverse()) if (part.length > 0) await save(part).catch(() => []);
    throw error;
  }
  return before.flat();
}
