import type { PickerKey } from "@parfocal/ui/components/comment-thread";
import type { ReactNode } from "react";
import { type MentionPicking, useMentionPicking } from "../screens/review/mention-picker.tsx";
import { useReferencePicking } from "./reference-picker.tsx";

export type CommentPicking = {
  readonly picker: ReactNode | undefined;
  readonly onPickerKey: ((key: PickerKey) => void) | undefined;
  readonly mentionNames: MentionPicking["mentionNames"];
};

export function useCommentPicking(
  text: string,
  setText: (next: string) => void,
  options: Parameters<typeof useMentionPicking>[2] = {},
): CommentPicking {
  const referencing = useReferencePicking(text, setText);
  const mentioning = useMentionPicking(text, setText, options);
  const picking = referencing ?? mentioning.picking;
  return {
    picker: picking?.picker,
    onPickerKey: picking?.onPickerKey,
    mentionNames: mentioning.mentionNames,
  };
}
