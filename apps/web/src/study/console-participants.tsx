import { Trans, useLingui } from "@lingui/react/macro";
import {
  getListStudySessionsQueryKey,
  useDeleteStudyRecording,
  useDeleteStudySession,
  useListStudyLinks,
  useListStudySessions,
  useMarkStudyDryRun,
} from "@parfocal/api-client";
import { Button } from "@parfocal/ui/components/button";
import { SmallModal } from "@parfocal/ui/components/small-modal";
import { useQueryClient } from "@tanstack/react-query";
import { type ReactNode, useState } from "react";
import { okData, QueryState } from "../screens/placeholder.tsx";
import { type ConsoleRow, consoleRows, type ParticipantState } from "./console-model.ts";
import { expiryWhen, timeOf } from "./remote-progress-time.ts";
import { round5Tasks, type StudySession } from "./study-model.ts";
import { fromServer } from "./study-results.ts";
import { openRecording, type Recording } from "./trace/open-recording.ts";
import { uploadedRecording } from "./trace/recording-source.ts";
import { ReplayPanel } from "./trace/replay-panel.tsx";

const pollMs = 5_000;

const polling = {
  retry: false,
  refetchInterval: (query: { state: { status: string } }) =>
    query.state.status === "error" ? false : pollMs,
};

const stateTone: Record<ParticipantState, string> = {
  "link-waiting": "border-line text-fg-dim",
  "link-expired": "border-line text-fg-faint line-through",
  joined: "border-accent text-accent",
  "in-progress": "border-transparent bg-accent-soft text-fg",
  done: "border-transparent bg-ok-fill text-on-ok",
  "dry-run": "border-dashed border-line-strong text-fg-dim",
};

function StateLabel({ state }: { state: ParticipantState }) {
  const text: Record<ParticipantState, ReactNode> = {
    "link-waiting": <Trans>Link sent</Trans>,
    "link-expired": <Trans>Link expired</Trans>,
    joined: <Trans>Joined</Trans>,
    "in-progress": <Trans>In progress</Trans>,
    done: <Trans>Done</Trans>,
    "dry-run": <Trans>Dry run</Trans>,
  };
  return (
    <span
      className={`inline-flex h-6 items-center rounded-full border px-2.5 text-caption font-medium whitespace-nowrap ${stateTone[state]}`}
      data-testid="study-participant-state"
    >
      {text[state]}
    </span>
  );
}

function ExpiryText({ iso }: { iso: string }) {
  const when = expiryWhen(iso);
  switch (when.day) {
    case "today":
      return <Trans>Not opened yet, expires at {when.time}</Trans>;
    case "tomorrow":
      return <Trans>Not opened yet, expires tomorrow at {when.time}</Trans>;
    case "later":
      return <Trans>Not opened yet, expires on {when.dateTime}</Trans>;
  }
}

function Progress({ row }: { row: ConsoleRow }) {
  const { t } = useLingui();
  const cells = Array.from({ length: row.total }, (_, index) => ({
    position: index + 1,
    outcome: row.outcomes[index],
  }));
  return (
    <div className="grid gap-1">
      <div
        className="flex gap-0.5"
        role="img"
        aria-label={t`${row.done} of ${row.total} tasks done`}
      >
        {cells.map((cell) => (
          <span
            key={cell.position}
            className={`h-2 w-3 rounded-[2px] ${cell.outcome === "done" ? "bg-ok" : cell.outcome === "gave-up" ? "bg-warn" : "bg-track"}`}
          />
        ))}
      </div>
      <span className="text-caption text-fg-dim" data-testid="study-participant-progress">
        {row.state === "link-waiting" && row.expiresAt !== undefined ? (
          <ExpiryText iso={row.expiresAt} />
        ) : row.state === "link-expired" ? (
          <Trans>Expired or replaced before it was opened</Trans>
        ) : row.state === "joined" ? (
          <Trans>Reading the consent screen</Trans>
        ) : (
          <>
            <Trans>
              {row.done} of {row.total} tasks done
            </Trans>
            {row.updatedAt === undefined ? null : (
              <span className="text-fg-faint">
                {" "}
                <Trans>at {timeOf(row.updatedAt)}</Trans>
              </span>
            )}
          </>
        )}
      </span>
    </div>
  );
}

type Replay = {
  key: string;
  code: string;
  recording: Recording;
  session: StudySession | undefined;
};

export function ConsoleParticipants() {
  const tasks = round5Tasks;
  const { t } = useLingui();
  const queryClient = useQueryClient();
  const listing = useListStudySessions({ query: polling });
  const links = okData(useListStudyLinks({ query: polling }).data)?.links ?? [];
  const marking = useMarkStudyDryRun({
    mutation: {
      onSuccess: () => queryClient.invalidateQueries({ queryKey: getListStudySessionsQueryKey() }),
    },
  });
  const deleting = useDeleteStudyRecording({
    mutation: {
      onSuccess: async (_done, { sessionKey }) => {
        setReplay((open) => (open?.key === sessionKey ? null : open));
        setAsking(null);
        setRemoved((keys) => new Set(keys).add(sessionKey));
        await queryClient.invalidateQueries({ queryKey: getListStudySessionsQueryKey() });
      },
    },
  });
  const deletingSession = useDeleteStudySession({
    mutation: {
      onSuccess: async (_done, { sessionKey }) => {
        setReplay((open) => (open?.key === sessionKey ? null : open));
        setAskingSession(null);
        await queryClient.invalidateQueries({ queryKey: getListStudySessionsQueryKey() });
      },
    },
  });
  const [askingSession, setAskingSession] = useState<ConsoleRow | null>(null);
  const [removed, setRemoved] = useState<ReadonlySet<string>>(new Set());
  const [asking, setAsking] = useState<ConsoleRow | null>(null);
  const [replay, setReplay] = useState<Replay | null>(null);
  const [fetching, setFetching] = useState<string | null>(null);
  const sessions = (okData(listing.data)?.sessions ?? []).map(fromServer);
  const rows = consoleRows(sessions, links, tasks.length);

  const showReplay = async (row: ConsoleRow) => {
    if (row.sessionKey === undefined) return;
    const key = row.sessionKey;
    setFetching(key);
    try {
      setReplay({
        key,
        code: row.code,
        recording: await openRecording(uploadedRecording(key)),
        session: sessions.find((entry) => entry.key === key)?.session,
      });
    } finally {
      setFetching(null);
    }
  };

  return (
    <>
      <QueryState label={t`participants`} isPending={listing.isPending} error={listing.error}>
        {rows.length === 0 ? (
          <p className="px-5 py-6 text-body-sm text-fg-dim" data-testid="study-participants-empty">
            <Trans>
              No participant yet. Prepare one above, or send a join link, and they show here as soon
              as they agree to start.
            </Trans>
          </p>
        ) : (
          <table className="w-full text-body-sm" data-testid="study-participants">
            <thead>
              <tr className="border-b border-line text-left text-caption text-fg-dim">
                <th className="py-2 pr-3 pl-5 font-medium">
                  <Trans>Code</Trans>
                </th>
                <th className="py-2 pr-3 font-medium">
                  <Trans>State</Trans>
                </th>
                <th className="py-2 pr-3 font-medium">
                  <Trans>Progress</Trans>
                </th>
                <th className="py-2 pr-5 text-right font-medium">
                  <span className="sr-only">
                    <Trans>Actions</Trans>
                  </span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr
                  key={row.sessionKey ?? `link-${row.code}`}
                  className={`border-b border-line last:border-b-0 ${replay?.key === row.sessionKey && row.sessionKey !== undefined ? "bg-surf-hl" : ""}`}
                  data-testid="study-participant-row"
                  data-code={row.code}
                  data-state={row.state}
                  data-session={row.sessionKey}
                  data-done={row.done}
                >
                  <td className="py-3 pr-3 pl-5 font-mono font-semibold text-body text-fg">
                    {row.code}
                  </td>
                  <td className="py-3 pr-3">
                    <StateLabel state={row.state} />
                  </td>
                  <td className="py-3 pr-3">
                    <Progress row={row} />
                  </td>
                  <td className="py-3 pr-5">
                    {row.sessionKey === undefined ? null : (
                      <div className="flex items-center justify-end gap-3">
                        <label className="flex items-center gap-1.5 text-caption text-fg-dim">
                          <input
                            type="checkbox"
                            className="accent-[var(--accent)]"
                            checked={row.dryRun}
                            disabled={marking.isPending}
                            onChange={(event) => {
                              if (row.sessionKey === undefined) return;
                              marking.mutate({
                                sessionKey: row.sessionKey,
                                data: { dry_run: event.target.checked },
                              });
                            }}
                          />
                          <Trans>Dry run</Trans>
                        </label>
                        {removed.has(row.sessionKey) && row.traceParts === 0 ? (
                          <span
                            className="text-caption text-fg-dim"
                            data-testid="study-recording-deleted"
                          >
                            <Trans>Recording deleted</Trans>
                          </span>
                        ) : (
                          <Button
                            size="sm"
                            disabled={row.traceParts === 0}
                            busy={fetching === row.sessionKey}
                            title={
                              row.traceParts === 0
                                ? t`Nothing recorded for this session yet`
                                : undefined
                            }
                            onClick={() => void showReplay(row)}
                          >
                            <Trans>Replay</Trans>
                          </Button>
                        )}
                        {row.traceParts === 0 ? null : (
                          <Button
                            size="sm"
                            variant="destructive"
                            busy={
                              deleting.isPending && deleting.variables.sessionKey === row.sessionKey
                            }
                            onClick={() => setAsking(row)}
                          >
                            <Trans>Delete recording</Trans>
                          </Button>
                        )}
                        <Button
                          size="sm"
                          variant="destructive"
                          busy={
                            deletingSession.isPending &&
                            deletingSession.variables.sessionKey === row.sessionKey
                          }
                          onClick={() => setAskingSession(row)}
                        >
                          <Trans>Delete session</Trans>
                        </Button>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </QueryState>
      <SmallModal
        open={asking !== null}
        onOpenChange={(open) => {
          if (!open && !deleting.isPending) setAsking(null);
        }}
        title={<Trans>Delete the recording of {asking?.code}?</Trans>}
        subtitle={
          <Trans>
            The replay goes away for good. The task results, timings and questionnaire answers stay.
          </Trans>
        }
        primaryLabel={<Trans>Delete recording</Trans>}
        primaryBusy={deleting.isPending}
        onPrimary={() => {
          if (asking?.sessionKey === undefined) return;
          deleting.mutate({ sessionKey: asking.sessionKey });
        }}
        onCancel={() => setAsking(null)}
      />
      <SmallModal
        open={askingSession !== null}
        onOpenChange={(open) => {
          if (!open && !deletingSession.isPending) setAskingSession(null);
        }}
        title={<Trans>Delete the session of {askingSession?.code}?</Trans>}
        subtitle={
          <Trans>
            The whole session goes away for good: the task results, timings, questionnaire answers
            and the recording.
          </Trans>
        }
        primaryLabel={<Trans>Delete session</Trans>}
        primaryBusy={deletingSession.isPending}
        onPrimary={() => {
          if (askingSession?.sessionKey === undefined) return;
          deletingSession.mutate({ sessionKey: askingSession.sessionKey });
        }}
        onCancel={() => setAskingSession(null)}
      />
      {replay === null ? null : (
        <section
          className="grid gap-4 border-t border-line px-5 py-5"
          aria-label={t`Session replay`}
          data-testid="study-replay-section"
          data-code={replay.code}
        >
          <div className="flex items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <h3 className="font-semibold text-body text-fg">
                <Trans>Replay of {replay.code}</Trans>
              </h3>
              {rows.find((row) => row.sessionKey === replay.key)?.dryRun === true ? (
                <span
                  className="flex items-center gap-2 text-body-sm text-fg-dim"
                  data-testid="replay-dry-run"
                >
                  <StateLabel state="dry-run" />
                  <Trans>Not counted in Analysis</Trans>
                </span>
              ) : null}
            </div>
            <Button size="sm" variant="ghost" onClick={() => setReplay(null)}>
              <Trans>Close the replay</Trans>
            </Button>
          </div>
          <ReplayPanel
            key={replay.key}
            {...replay.recording}
            session={replay.session}
            tasks={tasks}
          />
        </section>
      )}
    </>
  );
}
