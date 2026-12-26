import type { ModelRunDraft } from "@parfocal/api-client";

export type RunKeys = Map<string, string>;

export type SendRun = (draft: ModelRunDraft, key: string) => Promise<{ status: number }>;

export function keyOf(keys: RunKeys, draft: ModelRunDraft): string {
  const asked = JSON.stringify(draft);
  const known = keys.get(asked);
  if (known !== undefined) return known;
  const made = crypto.randomUUID();
  keys.set(asked, made);
  return made;
}

export async function startPlanned(
  drafts: readonly ModelRunDraft[],
  names: { name?: string },
  keys: RunKeys,
  send: SendRun,
): Promise<boolean> {
  for (const draft of drafts) {
    try {
      const answer = await send({ ...draft, ...names }, keyOf(keys, draft));
      if (answer.status !== 201) return false;
    } catch {
      return false;
    }
  }
  return true;
}
