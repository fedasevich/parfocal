import { Trans, useLingui } from "@lingui/react/macro";
import type { ReviewDecision } from "@parfocal/api-client";
import { Button } from "@parfocal/ui/components/button";
import { useEffect, useMemo, useRef, useState } from "react";
import { usePeople } from "../screens/people.ts";
import { currentType } from "../screens/review/current-type.ts";
import { countOf } from "../screens/review/decision-mapping.ts";
import { showsClaim } from "../screens/review/decision-style.ts";
import { disagreeOptions } from "../screens/review/disagree-reasons.ts";
import { fromMentionTokens } from "../screens/review/mention-picking.ts";
import {
  hasNote,
  type NoteDraft,
  reasonBody,
  toggleReason,
  withNote,
} from "../screens/review/note-model.ts";
import {
  answerLabel,
  NoteEditor,
  noteReasonsFor,
  SavedNote,
} from "../screens/review/object-card.tsx";
import { ObjectComments } from "../screens/review/object-comments.tsx";
import { answerOfNote, useOthersNotes } from "../screens/review/others-notes.ts";
import { useReviewSession } from "../screens/review/review-data.ts";
import { type Answer, reasonLabelsOf } from "../screens/review/review-state.ts";
import { useDecisionSaves } from "../screens/review/use-decision-saves.ts";
import { draftPlace, useKeptDraft } from "../session/kept-drafts.ts";

export const answerOfDecision = (decision: ReviewDecision): Answer => ({
  value: countOf(decision),
  raw: decision.answer,
  reasons: decision.reasons,
  note: decision.note,
});

function readNote(raw: string): NoteDraft | null {
  if (raw === "") return null;
  try {
    return JSON.parse(raw) as NoteDraft;
  } catch {
    return null;
  }
}

function useKeptNote(owner: string | undefined, id: string) {
  const [raw, setRaw] = useKeptDraft(owner, id, "");
  const draft = useMemo(() => readNote(raw), [raw]);
  const setDraft = (next: NoteDraft | null) => setRaw(next === null ? "" : JSON.stringify(next));
  return [draft, setDraft] as const;
}

export type NoteRequest = { readonly object: string; readonly count: number };

export function StageObjectNotes({
  taskId,
  slideId,
  object,
  editRequest = 0,
  reveal = 0,
  onAllComments,
}: {
  taskId: string;
  slideId: string;
  object: string;
  editRequest?: number;
  reveal?: number;
  onAllComments: () => void;
}) {
  const { t } = useLingui();
  const session = useReviewSession(taskId, slideId);
  const saves = useDecisionSaves(session, session.style);
  const othersOn = useOthersNotes(taskId, slideId, session.meId);
  const person = usePeople();
  const nameOf = (userId: string) => person(userId)?.name;
  const [draft, setDraft] = useKeptNote(
    session.meId,
    `note:${draftPlace(slideId, taskId)}#${object}`,
  );
  const item = session.objects.find((entry) => entry.object === object);
  const decision = session.decisions.get(object);
  const kept = decision ? answerOfDecision(decision) : undefined;
  const type =
    item !== undefined && showsClaim(session.style)
      ? currentType(item, session.classes, decision)
      : null;
  const about =
    item === undefined
      ? undefined
      : item.kind === "cell"
        ? type === null
          ? t`Cell`
          : t`${type} cell`
        : type === null
          ? t`Region`
          : t`${type} region`;
  const shown = kept
    ? {
        ...kept,
        reasons: decision ? reasonLabelsOf(decision, item, session.classes) : kept.reasons,
        note: kept.note === null ? null : fromMentionTokens(kept.note, nameOf),
      }
    : undefined;
  const own = shown && hasNote(kept) ? shown : undefined;
  const others = othersOn(object);
  const [asked, setAsked] = useState(false);
  const written =
    draft !== null &&
    shown !== undefined &&
    (asked ||
      draft.text.trim() !== (shown.note ?? "") ||
      draft.reasons.join() !== shown.reasons.join());
  const openNote = () => {
    setAsked(true);
    if (shown) setDraft({ reasons: shown.reasons, text: shown.note ?? "" });
  };
  const block = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (reveal > 0) block.current?.scrollIntoView({ block: "nearest" });
  }, [reveal]);
  const [handled, setHandled] = useState(0);
  useEffect(() => {
    if (editRequest <= handled || shown === undefined) return;
    setHandled(editRequest);
    setAsked(true);
    if (written) return;
    setDraft({ reasons: shown.reasons, text: shown.note ?? "" });
  }, [editRequest, handled, shown, written, setDraft]);
  const saveNote = () => {
    if (shown === undefined || item === undefined || draft === null) return;
    const next = withNote(shown, draft);
    saves.save(
      object,
      next.raw,
      next.value,
      reasonBody(next.reasons, next.value, item, session.classes),
      next.note,
    );
    setDraft(null);
  };
  const editor =
    draft !== null && written && item !== undefined ? (
      <NoteEditor
        focused={asked}
        object={object}
        reasons={noteReasonsFor(item, kept?.value, session.classes)}
        chosen={draft.reasons}
        text={draft.text}
        offReason={undefined}
        meId={session.meId}
        onReason={(reason) =>
          setDraft(
            toggleReason(
              draft,
              reason,
              disagreeOptions(item.kind, item.class_name, session.classes),
            ),
          )
        }
        onText={(text) => setDraft({ ...draft, text })}
        onSave={saveNote}
        onCancel={() => setDraft(null)}
      />
    ) : null;
  const mine =
    editor ??
    (own ? (
      <SavedNote
        answer={own}
        label={answerLabel(session.style, own, session.classes)}
        author={person(session.meId)}
        onEdit={openNote}
      />
    ) : shown ? (
      <Button size="sm" variant="secondary" className="justify-self-start" onClick={openNote}>
        <Trans>Add a note</Trans>
      </Button>
    ) : null);
  const notes =
    mine || others.length > 0 ? (
      <>
        {mine}
        {others.map((entry) => (
          <SavedNote
            key={entry.author_id}
            answer={answerOfNote(entry)}
            label={answerLabel(session.style, answerOfNote(entry), session.classes)}
            author={person(entry.author_id)}
          />
        ))}
      </>
    ) : null;
  return (
    <div ref={block} data-testid="stage-object-notes" className="grid min-w-0 scroll-mt-3 gap-3">
      <ObjectComments
        taskId={taskId}
        slideId={slideId}
        object={object}
        about={about}
        decisionNotes={notes}
        threads={session.threads}
        meId={session.meId}
        blind={session.task?.blinded ?? false}
        blindReviewers={[]}
        onClose={onAllComments}
      />
    </div>
  );
}
