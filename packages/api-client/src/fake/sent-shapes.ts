const sentKey = "parfocal.fake.sent-shapes";

type SentShape = { readonly id: string; readonly version: number };

type Sent = Record<string, SentShape>;

let sentMemory: Sent = {};

const sentSession = (): Storage | null =>
  typeof sessionStorage === "undefined" ? null : sessionStorage;

const readSent = (): Sent => {
  const stored = sentSession()?.getItem(sentKey);
  return stored === null || stored === undefined ? sentMemory : (JSON.parse(stored) as Sent);
};

export function resetFakeSentShapes(): void {
  sentMemory = {};
  sentSession()?.removeItem(sentKey);
}

export function storedOnce<Item extends SentShape & { deleted_at: string | null }>(
  place: string,
  clientId: string | null | undefined,
  existing: readonly Item[],
  make: () => Item,
): { readonly item: Item; readonly isNew: boolean } {
  if (clientId === null || clientId === undefined) return { item: make(), isNew: true };
  const key = `${place}/${clientId}`;
  const sent = readSent();
  const earlier = sent[key] as Item | undefined;
  if (earlier !== undefined) {
    const kept = existing.find((item) => item.id === earlier.id);
    const gone = { version: earlier.version + 1, deleted_at: new Date().toISOString() };
    return { item: kept ?? { ...earlier, ...gone }, isNew: false };
  }
  const item = make();
  sentMemory = { ...sent, [key]: item };
  sentSession()?.setItem(sentKey, JSON.stringify(sentMemory));
  return { item, isNew: true };
}
