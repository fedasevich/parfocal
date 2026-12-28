type Page<Item> = { readonly total: number; readonly objects: readonly Item[] };

export const PAGES_AT_ONCE = 4;
const TRIES = 3;

async function sideBySide<Result>(
  offsets: readonly number[],
  read: (offset: number) => Promise<Result>,
): Promise<Result[]> {
  const found: Result[] = [];
  let next = 0;
  let failed = false;
  const reader = async () => {
    while (!failed && next < offsets.length) {
      const at = next;
      next += 1;
      try {
        found[at] = await read(offsets[at] as number);
      } catch (error) {
        failed = true;
        throw error;
      }
    }
  };
  await Promise.all(Array.from({ length: PAGES_AT_ONCE }, reader));
  return found;
}

export async function everyPage<Read extends Page<unknown>>(
  read: (offset: number) => Promise<Read>,
  keyOf: (item: Read["objects"][number]) => string,
  stampOf: (page: Read) => string = (page) => String(page.total),
): Promise<{ readonly first: Read; readonly objects: Read["objects"][number][] }> {
  for (let attempt = 0; attempt < TRIES; attempt += 1) {
    const first = await read(0);
    const size = first.objects.length;
    const offsets =
      size === 0
        ? []
        : Array.from({ length: Math.ceil(first.total / size) - 1 }, (_, at) => (at + 1) * size);
    const rest = await sideBySide(offsets, read);
    const objects: Read["objects"][number][] = [first, ...rest].flatMap((page) => [
      ...page.objects,
    ]);
    const steady = rest.every((page) => stampOf(page) === stampOf(first));
    if (steady && new Set(objects.map(keyOf)).size === objects.length) return { first, objects };
  }
  throw new Error("The list kept changing while it was read");
}
