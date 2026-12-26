import { Trans, useLingui } from "@lingui/react/macro";
import { InlineError } from "@parfocal/ui/components/banner";
import { CommentComposer } from "@parfocal/ui/components/comment-thread";
import { ObjectIdTag } from "@parfocal/ui/components/tag";
import { TextLink } from "@parfocal/ui/components/text-link";
import { useEffect, useRef, useState } from "react";
import { useKeptDraft } from "../session/kept-drafts.ts";
import type { DraftIds } from "./comment-drafts.ts";
import { useCommentPicking } from "./comment-picking.tsx";
import { type CommentTarget, targetLabel } from "./comment-target.ts";
import type { Point } from "./polygon-draft.ts";
import type { StageRect } from "./stage-size.ts";

const room = { width: 288, height: 190, gap: 12, edge: 8 };

function placeFor(at: Point, rect: StageRect) {
  const left = Math.max(room.edge, Math.min(at.x + room.gap, rect.width - room.width - room.edge));
  const above = at.y + room.gap + room.height > rect.height && at.y > rect.height / 2;
  const inside = (from: number) =>
    Math.max(room.edge, Math.min(from, rect.height - room.height - room.edge));
  return above
    ? { left, bottom: inside(rect.height - at.y + room.gap) }
    : { left, top: inside(at.y + room.gap) };
}

export function TargetComposer({
  target,
  at,
  rect,
  offReason,
  failed,
  busy,
  onSend,
  onCancel,
  onPinInstead,
  owner,
  draftIds,
  onWritten,
}: {
  target: CommentTarget;
  at: Point;
  rect: StageRect;
  offReason: string | undefined;
  failed: boolean;
  busy: boolean;
  onSend: (text: string) => void;
  onCancel: () => void;
  onPinInstead: (() => void) | undefined;
  owner: string | undefined;
  draftIds: DraftIds;
  onWritten: (written: boolean) => void;
}) {
  const { t } = useLingui();
  const [text, keepText] = useKeptDraft(owner, draftIds.id, "", draftIds.earlier);
  const [resumed] = useState(text !== "");
  const setText = (next: string) => {
    keepText(next);
    onWritten(next.trim() !== "");
  };
  const section = useRef<HTMLElement | null>(null);
  const picking = useCommentPicking(text, setText);
  const label = targetLabel(target);
  const point = target.kind === "point";
  useEffect(() => {
    const words = section.current?.querySelector("textarea");
    words?.focus();
    words?.setSelectionRange(words.value.length, words.value.length);
  }, []);
  const close = useRef(onCancel);
  close.current = onCancel;
  useEffect(() => {
    const away = (event: PointerEvent) => {
      if (event.target instanceof Node && section.current?.contains(event.target)) return;
      close.current();
    };
    window.addEventListener("pointerdown", away, true);
    return () => window.removeEventListener("pointerdown", away, true);
  }, []);
  return (
    <section
      ref={section}
      aria-label={point ? t`New pinned thread` : t`New thread on ${label}`}
      data-testid="pin-composer"
      data-target={target.kind}
      data-theme="dark"
      className="pointer-events-auto absolute z-12 grid w-72 gap-2 rounded-ctl border border-line bg-chrome p-3 text-fg shadow-pop"
      style={placeFor(at, rect)}
      onKeyDown={(event) => {
        if (event.key !== "Escape") return;
        event.preventDefault();
        event.stopPropagation();
        onCancel();
      }}
    >
      {point ? null : (
        <div className="flex items-center justify-between gap-2 text-body-sm">
          <span data-testid="comment-target" className="flex min-w-0 items-center gap-1.5">
            <Trans>Comment on</Trans>{" "}
            {target.kind === "object" ? (
              <ObjectIdTag>{label}</ObjectIdTag>
            ) : (
              <b className="truncate font-semibold">{label}</b>
            )}
          </span>
          {onPinInstead ? (
            <TextLink size="caption" className="shrink-0" onClick={onPinInstead}>
              <Trans>Pin the point instead</Trans>
            </TextLink>
          ) : null}
        </div>
      )}
      <CommentComposer
        value={text}
        onValueChange={setText}
        onSend={() => {
          if (!busy) onSend(text);
        }}
        label={point ? t`Comment at the pin` : t`Comment on ${label}`}
        offReason={offReason}
        busy={busy}
        onPickerKey={picking.onPickerKey}
        picker={picking.picker}
        mentionNames={picking.mentionNames}
        hint={
          resumed && text.trim() !== "" ? (
            <TextLink
              size="caption"
              onClick={() => {
                setText("");
                onCancel();
              }}
            >
              <Trans>Discard draft</Trans>
            </TextLink>
          ) : null
        }
      />
      {failed ? (
        <InlineError>
          <Trans>The thread did not save. Try again.</Trans>
        </InlineError>
      ) : null}
    </section>
  );
}
