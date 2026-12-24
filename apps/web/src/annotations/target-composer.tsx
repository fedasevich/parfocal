import { Trans, useLingui } from "@lingui/react/macro";
import { InlineError } from "@parfocal/ui/components/banner";
import { CommentComposer } from "@parfocal/ui/components/comment-thread";
import { ObjectIdTag } from "@parfocal/ui/components/tag";
import { TextLink } from "@parfocal/ui/components/text-link";
import { useEffect, useRef, useState } from "react";
import { useCommentPicking } from "./comment-picking.tsx";
import { type CommentTarget, targetLabel } from "./comment-target.ts";
import type { Point } from "./polygon-draft.ts";

export function TargetComposer({
  target,
  at,
  offReason,
  failed,
  busy,
  onSend,
  onCancel,
  onPinInstead,
}: {
  target: CommentTarget;
  at: Point;
  offReason: string | undefined;
  failed: boolean;
  busy: boolean;
  onSend: (text: string) => void;
  onCancel: () => void;
  onPinInstead: (() => void) | undefined;
}) {
  const { t } = useLingui();
  const [text, setText] = useState("");
  const section = useRef<HTMLElement | null>(null);
  const picking = useCommentPicking(text, setText);
  const label = targetLabel(target);
  const point = target.kind === "point";
  useEffect(() => {
    section.current?.querySelector("textarea")?.focus();
  }, []);
  return (
    <section
      ref={section}
      aria-label={point ? t`New pinned thread` : t`New thread on ${label}`}
      data-testid="pin-composer"
      data-target={target.kind}
      data-theme="dark"
      className="pointer-events-auto absolute z-10 grid w-72 gap-2 rounded-ctl border border-line bg-chrome p-3 text-fg shadow-pop"
      style={{ left: at.x + 12, top: at.y + 12 }}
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
      />
      {failed ? (
        <InlineError>
          <Trans>The thread did not save. Try again.</Trans>
        </InlineError>
      ) : null}
    </section>
  );
}
