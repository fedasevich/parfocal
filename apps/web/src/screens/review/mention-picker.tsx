import { useGetMe } from "@parfocal/api-client";
import { MentionPicker, type PickerKey } from "@parfocal/ui/components/comment-thread";
import { type ReactNode, useState } from "react";
import { okData } from "../placeholder.tsx";
import {
  type Mentionable,
  mentionKeyStep,
  mentionOptions,
  mentionQuery,
  withMention,
} from "./mention-picking.ts";
import { useMentionable } from "./use-mentionable.ts";

export type Picking = {
  readonly picker: ReactNode | undefined;
  readonly onPickerKey: (key: PickerKey) => void;
};

export type MentionPicking = {
  readonly picking: Picking | null;
  readonly mentionNames: readonly string[];
};

type MentionPickingOptions = {
  meId?: string | undefined;
  blindReviewers?: readonly string[] | undefined;
  members?: Mentionable[] | undefined;
};

export function useMentionPicking(
  text: string,
  setText: (next: string) => void,
  { meId, blindReviewers = [], members: given }: MentionPickingOptions = {},
): MentionPicking {
  const loaded = useMentionable();
  const me = okData(useGetMe().data)?.user_id;
  const members = given ?? loaded;
  const [active, setActive] = useState(0);
  const mentionNames = members.map((member) => member.name);
  const query = mentionQuery(text);
  if (query === undefined) return { picking: null, mentionNames };
  const options = mentionOptions(text, members, meId ?? me, [...blindReviewers]);
  const pickable = options.filter((option) => !option.disabledReason);
  const at = Math.max(0, Math.min(active, pickable.length - 1));
  const chosen = pickable[at];
  const pick = (id: string | undefined) => {
    const name = members.find((member) => member.id === id)?.name;
    if (name) setText(withMention(text, name));
    setActive(0);
  };
  return {
    mentionNames,
    picking: {
      picker: <MentionPicker options={options} activeId={chosen?.id} query={query} onPick={pick} />,
      onPickerKey: (key) => {
        if (
          key === "Escape" ||
          (pickable.length === 0 && key !== "ArrowDown" && key !== "ArrowUp")
        ) {
          setText(`${text} `);
          return;
        }
        if (key === "ArrowDown" || key === "ArrowUp") {
          setActive(mentionKeyStep(key, at, pickable.length));
          return;
        }
        pick(chosen?.id);
      },
    },
  };
}
