import { asciiObjectId } from "@parfocal/ui/lib/object-id";
import { useMemo } from "react";
import { commentDraftId, keepDraft, readDraft, useDraftText } from "../session/kept-drafts.ts";
import type { CommentDraft, CommentTarget } from "./comment-target.ts";

export type DraftIds = { readonly id: string; readonly earlier?: string };

export type PlacedDraft = { readonly key: string; readonly draft: CommentDraft };

const noDrafts: readonly PlacedDraft[] = [];

const listId = (place: string) => `comment-places:${place}`;

function readPlaced(raw: string | undefined): readonly PlacedDraft[] {
  if (!raw) return noDrafts;
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as PlacedDraft[]) : noDrafts;
  } catch {
    return noDrafts;
  }
}

export function draftKeyOf(target: CommentTarget, inTask: boolean): string {
  switch (target.kind) {
    case "object": {
      const id = asciiObjectId(target.objectId);
      return inTask || target.resultSet === undefined ? id : `${target.resultSet}:${id}`;
    }
    case "point":
      return `point:${target.at.x},${target.at.y}`;
    case "region":
    case "shape":
      return `${target.kind}:${target.extent.join()}`;
    case "selection":
      return `selection:${target.shapes.join()}`;
    case "layer":
      return `layer:${target.layer}`;
  }
}

export function draftIdsOf(place: string, key: string, threadId: string | undefined): DraftIds {
  const id = commentDraftId(undefined, key, place);
  return threadId === undefined ? { id } : { id: commentDraftId(threadId, "", ""), earlier: id };
}

export function placeDraft(
  owner: string,
  place: string,
  key: string,
  draft: CommentDraft,
  written: boolean,
) {
  const placed = readPlaced(readDraft(owner, listId(place)));
  const known = placed.some((item) => item.key === key);
  if (known === written) return;
  const next = written ? [...placed, { key, draft }] : placed.filter((item) => item.key !== key);
  keepDraft(owner, listId(place), next.length === 0 ? "" : JSON.stringify(next));
}

export function usePlacedDrafts(owner: string | undefined, place: string) {
  const raw = useDraftText(owner, listId(place));
  return useMemo(() => readPlaced(raw), [raw]);
}
