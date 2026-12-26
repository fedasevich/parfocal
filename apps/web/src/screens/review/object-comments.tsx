import { Trans, useLingui } from "@lingui/react/macro";
import {
  getGetThreadQueryKey,
  getListThreadsQueryKey,
  type Message,
  useCreateThread,
  useGetReviewTask,
  useGetThread,
  useReplyToThread,
} from "@parfocal/api-client";
import { InlineError } from "@parfocal/ui/components/banner";
import {
  CommentComposer,
  type CommentMessage,
  CommentThread,
} from "@parfocal/ui/components/comment-thread";
import { IconButton } from "@parfocal/ui/components/icon-button";
import { ObjectIdTag } from "@parfocal/ui/components/tag";
import { Zone } from "@parfocal/ui/components/zone";
import { asciiObjectId, sameObjectId } from "@parfocal/ui/lib/object-id";
import { useQueryClient } from "@tanstack/react-query";
import { type ReactNode, useState } from "react";
import { useCommentPicking } from "../../annotations/comment-picking.tsx";
import { objectAnchor } from "../../annotations/comment-target.ts";
import { commentBody } from "../../annotations/reference-tokens.ts";
import { commentDraftId, draftPlace, useKeptDraft } from "../../session/kept-drafts.ts";
import { usePeople } from "../people.ts";
import { okData } from "../placeholder.tsx";
import { pinTitle } from "./comment-pin.ts";
import { fromMentionTokens } from "./mention-picking.ts";
import type { SlideThread } from "./review-data.ts";
import { useMentionable } from "./use-mentionable.ts";

const stamp = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
});

export const formatStamp = (at: string) => stamp.format(new Date(at)).replace(",", "");

export function useThreadMessages(
  taskId: string,
  slideId: string,
  thread: SlideThread | undefined,
  meId: string | undefined,
) {
  const person = usePeople();
  const researcher = okData(useGetReviewTask(taskId).data)?.created_by_user_id;
  const messages = okData(
    useGetThread(taskId, slideId, thread?.id ?? "", { query: { enabled: thread !== undefined } })
      .data,
  )?.messages;
  const toMessage = (message: Message): CommentMessage => ({
    id: message.id,
    author: person(message.author_id) ?? { name: "Someone", initials: "?", color: "#64748b" },
    you: message.author_id === meId,
    researcher: message.author_id === researcher,
    at: formatStamp(message.created_at),
    text: fromMentionTokens(message.body, (userId) => person(userId)?.name),
    replyTo: null,
  });
  return thread ? (messages ?? []).map(toMessage) : [];
}

type ThreadBodyProps = {
  taskId: string;
  slideId: string;
  object: string;
  thread: SlideThread | undefined;
  meId: string | undefined;
  blind: boolean;
  blindReviewers: string[];
  initialDraft?: string;
  offReason?: string | undefined;
  onSent?: (text: string) => void;
};

export function ObjectThread({
  taskId,
  slideId,
  object,
  thread,
  meId,
  blind,
  blindReviewers,
  initialDraft = "",
  offReason,
  onSent,
}: ThreadBodyProps) {
  const { t } = useLingui();
  const loaded = useThreadMessages(taskId, slideId, thread, meId);
  const members = useMentionable();
  const queryClient = useQueryClient();
  const place = draftPlace(slideId, taskId);
  const [draft, setDraft] = useKeptDraft(
    meId,
    commentDraftId(thread?.id, asciiObjectId(object), place),
    initialDraft,
    commentDraftId(undefined, asciiObjectId(object), place),
  );
  const [replyTo, setReplyTo] = useState<string | null>(null);
  const messages = loaded;
  const picking = useCommentPicking(draft, setDraft, {
    meId,
    members,
    blindReviewers: blind ? blindReviewers : [],
  });
  const posted = (text: string) => {
    void queryClient.invalidateQueries({ queryKey: getListThreadsQueryKey(taskId, slideId) });
    if (thread) {
      void queryClient.invalidateQueries({
        queryKey: getGetThreadQueryKey(taskId, slideId, thread.id),
      });
    }
    setDraft("");
    setReplyTo(null);
    onSent?.(text);
  };
  const create = useCreateThread({ mutation: { onSuccess: (_, sent) => posted(sent.data.body) } });
  const reply = useReplyToThread({ mutation: { onSuccess: (_, sent) => posted(sent.data.body) } });
  const pending = create.isPending || reply.isPending;
  const failed = create.isError || reply.isError;
  const send = () => {
    const text = draft.trim();
    if (!text || meId === undefined || pending) return;
    const body = commentBody(text, members);
    if (thread) {
      reply.mutate({ taskId, slideId, threadId: thread.id, data: { body } });
      return;
    }
    create.mutate({
      taskId,
      slideId,
      data: {
        title: pinTitle(text),
        body,
        anchor: { ...objectAnchor(object), geometry: null, offset: null },
      },
    });
  };
  const replyingTo = replyTo ? messages.find((message) => message.id === replyTo) : undefined;
  return (
    <div className="grid gap-4">
      {messages.length ? (
        <CommentThread messages={messages} onReply={setReplyTo} />
      ) : (
        <p className="m-0 text-body-sm text-fg-dim">
          {object ? (
            <Trans>No comments on {object} yet. Write the first one below.</Trans>
          ) : (
            <Trans>No comments yet. Write the first one below.</Trans>
          )}
        </p>
      )}
      <CommentComposer
        value={draft}
        onValueChange={setDraft}
        onSend={send}
        label={t`Comment on ${object}`}
        hint={
          blind
            ? t`Blind review. Other reviewers see it after they submit.`
            : t`Everyone on the task sees it.`
        }
        offReason={offReason}
        busy={pending}
        replyingTo={replyingTo?.author.name}
        onCancelReply={() => setReplyTo(null)}
        onPickerKey={picking.onPickerKey}
        picker={picking.picker}
        mentionNames={picking.mentionNames}
      />
      {failed ? (
        <InlineError>
          <Trans>The comment did not save. Try again.</Trans>
        </InlineError>
      ) : null}
    </div>
  );
}

type ObjectCommentsProps = Omit<ThreadBodyProps, "thread"> & {
  threads: SlideThread[];
  about?: string | undefined;
  decisionNotes?: ReactNode;
  onClose: () => void;
};

export function ObjectComments({
  object,
  threads,
  about,
  decisionNotes = null,
  onClose,
  ...props
}: ObjectCommentsProps) {
  const { t } = useLingui();
  const thread = threads.find((item) => sameObjectId(item.anchor, object));
  return (
    <>
      <Zone
        highlight
        title={
          <span className="inline-flex flex-wrap items-center gap-1.5">
            <Trans>
              Comments on <ObjectIdTag size="lg">{object}</ObjectIdTag>
            </Trans>
          </span>
        }
        sub={about}
        end={
          <IconButton
            icon="close"
            size="sm"
            label={t`All comments on this slide`}
            onClick={onClose}
          />
        }
      >
        <ObjectThread key={object} object={object} thread={thread} {...props} />
      </Zone>
      {decisionNotes ? (
        <Zone aria-label={t`Decision notes on ${object}`} title={t`Decision notes`}>
          {decisionNotes}
        </Zone>
      ) : null}
    </>
  );
}
