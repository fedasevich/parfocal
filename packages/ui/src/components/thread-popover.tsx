import { Trans, useLingui } from "@lingui/react/macro";
import { Button } from "@parfocal/ui/components/button";
import {
  CommentComposer,
  type CommentComposerProps,
  type CommentMessage,
  CommentThread,
} from "@parfocal/ui/components/comment-thread";
import { CommentThreadSkeleton } from "@parfocal/ui/components/comment-thread-skeleton";
import { IconButton } from "@parfocal/ui/components/icon-button";
import { cn } from "@parfocal/ui/lib/utils";
import type * as React from "react";

type ThreadMeasurement = {
  label: string;
  values: { name: string; value: string }[];
};

function MeasurementEmbed({ measurement }: { measurement: ThreadMeasurement }) {
  return (
    <figure
      data-slot="thread-measurement"
      className="m-0 grid gap-1 rounded-ctl border border-line bg-chrome-2 px-2.5 py-2"
    >
      <figcaption className="text-caption font-semibold text-fg-dim">
        {measurement.label}
      </figcaption>
      <dl className="m-0 flex flex-wrap gap-x-4 gap-y-0.5 text-body-sm">
        {measurement.values.map((entry) => (
          <div key={entry.name} className="flex items-baseline gap-1.5">
            <dt className="text-fg-dim">{entry.name}</dt>
            <dd className="m-0 font-mono font-semibold text-fg">{entry.value}</dd>
          </div>
        ))}
      </dl>
    </figure>
  );
}

type ThreadPopoverProps = Omit<React.ComponentProps<"section">, "title" | "children"> & {
  title: string;
  resolved: boolean;
  messages: CommentMessage[];
  measurement?: ThreadMeasurement | undefined;
  loading?: boolean;
  pendingLines?: readonly number[];
  failed?: boolean;
  busy?: boolean;
  reply: string;
  onReplyChange: (value: string) => void;
  replyPicker?: React.ReactNode;
  onReplyPickerKey?: CommentComposerProps["onPickerKey"];
  replyMentionNames?: CommentComposerProps["mentionNames"];
  onSend: () => void;
  offReason?: string | undefined;
  toggling?: boolean;
  onToggleResolved: () => void;
  onClose: () => void;
};

function ThreadPopover({
  title,
  resolved,
  messages,
  measurement,
  loading = false,
  pendingLines,
  failed = false,
  busy = false,
  reply,
  onReplyChange,
  replyPicker,
  onReplyPickerKey,
  replyMentionNames,
  onSend,
  offReason,
  toggling = false,
  onToggleResolved,
  onClose,
  className,
  onKeyDown,
  ...props
}: ThreadPopoverProps) {
  const { t } = useLingui();

  return (
    <section
      data-slot="thread-popover"
      data-theme="dark"
      data-resolved={resolved}
      aria-label={t`Thread: ${title}`}
      className={cn(
        "grid w-80 gap-3 rounded-zone border border-line-strong bg-chrome p-3 text-fg shadow-pop",
        className,
      )}
      {...props}
      onKeyDown={(event) => {
        onKeyDown?.(event);
        if (event.key !== "Escape" || event.defaultPrevented) return;
        event.preventDefault();
        event.stopPropagation();
        onClose();
      }}
    >
      <header className="flex items-start gap-2">
        <h3 className="m-0 min-w-0 flex-1 text-body font-semibold leading-snug text-fg">{title}</h3>
        <Button
          size="sm"
          variant={resolved ? "secondary" : "primary"}
          busy={toggling}
          onClick={onToggleResolved}
        >
          {resolved ? t`Reopen` : t`Resolve`}
        </Button>
        <IconButton icon="close" label={t`Close thread`} size="sm" onClick={onClose} />
      </header>
      {resolved ? (
        <p role="status" className="m-0 text-caption text-fg-dim">
          <Trans>Resolved. Reopen it to keep talking.</Trans>
        </p>
      ) : null}
      {measurement ? <MeasurementEmbed measurement={measurement} /> : null}
      <div className="max-h-64 overflow-y-auto pr-1">
        {loading ? (
          <CommentThreadSkeleton lines={pendingLines} />
        ) : (
          <CommentThread messages={messages} />
        )}
      </div>
      <CommentComposer
        value={reply}
        onValueChange={onReplyChange}
        picker={replyPicker}
        onPickerKey={onReplyPickerKey}
        mentionNames={replyMentionNames}
        onSend={onSend}
        label={t`Reply to this thread`}
        placeholder={t`Write a reply`}
        sendLabel={t`Reply`}
        offReason={offReason}
        busy={busy}
      />
      {failed ? (
        <p role="alert" className="m-0 text-body-sm text-bad">
          <Trans>That did not save. Try again.</Trans>
        </p>
      ) : null}
    </section>
  );
}

export { MeasurementEmbed, type ThreadMeasurement, ThreadPopover, type ThreadPopoverProps };
