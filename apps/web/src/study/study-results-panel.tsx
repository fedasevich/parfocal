import { plural } from "@lingui/core/macro";
import { Trans, useLingui } from "@lingui/react/macro";
import { useListStudySessions } from "@parfocal/api-client";
import { Button } from "@parfocal/ui/components/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@parfocal/ui/components/table";
import type { ReactNode } from "react";
import { okData, QueryState } from "../screens/placeholder.tsx";
import { roundFourReported } from "./round-four.ts";
import {
  attemptsCsv,
  finalAnswers,
  fromServer,
  type MetricRow,
  notesByTask,
  participantTable,
  resultsJson,
  type ServerSession,
  susSummary,
  taskTable,
  thisRound,
} from "./study-results.ts";

const dash = "-";

const seconds = (ms: number | null): string => (ms === null ? dash : `${(ms / 1000).toFixed(1)} s`);

const decimal = (value: number | null, digits = 1): string =>
  value === null ? dash : value.toFixed(digits);

const percent = (part: number, whole: number): string =>
  whole === 0 ? dash : `${Math.round((part / whole) * 100)}%`;

const save = (name: string, type: string, text: string) => {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([text], { type }));
  link.download = name;
  link.click();
  URL.revokeObjectURL(link.href);
};

function MetricTable(props: {
  rows: (MetricRow & { sus?: number | null })[];
  testId: string;
  first: ReactNode;
  sus?: boolean;
}) {
  const { t } = useLingui();
  const { rows, testId, first } = props;
  return (
    <Table scrollLabel={t`Uploaded results`} data-testid={testId}>
      <TableHeader>
        <TableRow>
          <TableHead>{first}</TableHead>
          <TableHead className="text-right">
            <Trans>Success</Trans>
          </TableHead>
          <TableHead className="text-right">
            <Trans>Median time</Trans>
          </TableHead>
          <TableHead className="text-right">
            <Trans>Mean clicks</Trans>
          </TableHead>
          <TableHead className="text-right">
            <Trans>Dead clicks</Trans>
          </TableHead>
          <TableHead className="text-right">
            <Trans>Mean SEQ</Trans>
          </TableHead>
          <TableHead className="text-right">
            <Trans>First click correct</Trans>
          </TableHead>
          <TableHead className="text-right">
            <Trans>Time to first action</Trans>
          </TableHead>
          <TableHead className="text-right">
            <Trans>Path straightness</Trans>
          </TableHead>
          {props.sus ? (
            <TableHead className="text-right">
              <Trans>SUS</Trans>
            </TableHead>
          ) : null}
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((row) => (
          <TableRow key={row.key} data-testid={`${testId}-row`}>
            <TableCell className="text-fg">{row.label}</TableCell>
            <TableCell kind="number" data-testid="success">
              {row.successes}/{row.attempts}
            </TableCell>
            <TableCell kind="number">{seconds(row.medianDurationMs)}</TableCell>
            <TableCell kind="number">{decimal(row.meanClicks)}</TableCell>
            <TableCell kind="number">
              {row.deadClicks} ({percent(row.deadClicks, row.clicks)})
            </TableCell>
            <TableCell kind="number">{decimal(row.meanSeq)}</TableCell>
            <TableCell kind="number">
              {row.firstClickJudged === 0
                ? dash
                : `${row.firstClickCorrect}/${row.firstClickJudged}`}
            </TableCell>
            <TableCell kind="number">{seconds(row.medianTimeToFirstActionMs)}</TableCell>
            <TableCell kind="number">{decimal(row.meanPathStraightness, 2)}</TableCell>
            {props.sus ? <TableCell kind="number">{decimal(row.sus ?? null)}</TableCell> : null}
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

function NoteList({
  notes,
  label,
}: {
  notes: { participant: string; text: string }[];
  label: ReactNode;
}) {
  if (notes.length === 0) return null;
  return (
    <div className="grid gap-0.5">
      <p className="text-caption font-semibold text-fg-dim">{label}</p>
      <ul className="grid gap-0.5 text-body-sm text-fg">
        {notes.map((note) => (
          <li key={`${note.participant}-${note.text}`}>
            <span className="font-mono text-fg-dim">{note.participant}</span> {note.text}
          </li>
        ))}
      </ul>
    </div>
  );
}

function RoundCompare({ sessions }: { sessions: ServerSession[] }) {
  const now = thisRound(sessions);
  const four = roundFourReported;
  const rows: {
    key: string;
    label: ReactNode;
    four: string;
    now: string;
    differs?: ReactNode;
  }[] = [
    {
      key: "completed",
      label: <Trans>Tasks completed</Trans>,
      four: `${four.tasksCompleted} of ${four.tasksAttempted}`,
      now: `${now.tasksCompleted} of ${now.tasksAttempted}`,
    },
    {
      key: "seq",
      label: <Trans>Mean SEQ of 7</Trans>,
      four: `${four.meanSeq}`,
      now: decimal(now.meanSeq),
    },
    {
      key: "seq-high",
      label: <Trans>Tasks rated 6 or 7</Trans>,
      four: `${four.seqSixOrSeven} of ${four.seqRated}`,
      now: `${now.seqSixOrSeven} of ${now.seqRated}`,
    },
    {
      key: "seq-low",
      label: <Trans>Tasks rated below 4</Trans>,
      four: `${four.seqBelowFour}`,
      now: `${now.seqBelowFour}`,
    },
    {
      key: "sus",
      label: <Trans>Mean SUS</Trans>,
      four: `${four.meanSus}`,
      now: decimal(now.meanSus),
    },
    {
      key: "sus-each",
      label: <Trans>SUS per participant</Trans>,
      four: four.susByParticipant.map((row) => `${row.participant} ${row.score}`).join(", "),
      now: now.susByParticipant.map((row) => `${row.participant} ${row.score}`).join(", ") || dash,
    },
    {
      key: "dead",
      label: <Trans>Dead clicks</Trans>,
      four: `${four.deadClickPercent}% (${four.deadClicks} of ${four.clicks})`,
      now: `${percent(now.deadClicks, now.clicks)} (${now.deadClicks} of ${now.clicks})`,
      differs: (
        <Trans>
          Both count a click in the app on nothing that reacts, but this round judges it by whether
          the page or the slide view changed within 800 ms and skips drags, where round 4 listed
          which mock elements could be clicked.
        </Trans>
      ),
    },
    {
      key: "silent",
      label: <Trans>Control presses with no change, the earlier round 5 rule</Trans>,
      four: dash,
      now: now.silentControlClicks === null ? dash : `${now.silentControlClicks} of ${now.clicks}`,
      differs: <Trans>Round 4 did not measure this.</Trans>,
    },
    {
      key: "first-action",
      label: <Trans>Median time to first action</Trans>,
      four: `${four.medianTimeToFirstActionSeconds} s`,
      now: seconds(now.medianTimeToFirstActionMs),
      differs: (
        <Trans>
          Both run from the task start to the first click or key that does something, but this round
          counts a key only when the page changed after it.
        </Trans>
      ),
    },
    {
      key: "first-input",
      label: <Trans>Median time to first input, the earlier round 5 rule</Trans>,
      four: dash,
      now: seconds(now.medianTimeToFirstInputMs),
      differs: <Trans>Round 4 did not measure this.</Trans>,
    },
  ];
  return (
    <section className="grid gap-2" data-testid="study-round-compare">
      <h3 className="font-semibold text-fg">
        <Trans>Round 4 against this round</Trans>
      </h3>
      <p className="text-body-sm text-fg-dim">
        <Trans>
          Round 4 figures are the ones its deck reported, quoted as they are. Round 1 reported a
          mean SUS of {four.roundOneSus}. This round counts every session that is not a dry run.
        </Trans>
      </p>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>
              <Trans>Measure</Trans>
            </TableHead>
            <TableHead>
              <Trans>Round 4, reported</Trans>
            </TableHead>
            <TableHead>
              <Trans>This round</Trans>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row) => (
            <TableRow key={row.key} data-testid={`compare-${row.key}`}>
              <TableCell className="whitespace-normal text-fg">
                {row.label}
                {row.differs === undefined ? null : (
                  <span className="block text-caption text-fg-dim" data-testid="compare-differs">
                    {row.differs}
                  </span>
                )}
              </TableCell>
              <TableCell kind="id" data-testid="round-four">
                {row.four}
              </TableCell>
              <TableCell kind="id" data-testid="this-round">
                {row.now}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </section>
  );
}

export function StudyResultsPanel() {
  const { t } = useLingui();
  const listing = useListStudySessions();
  const sessions = (okData(listing.data)?.sessions ?? []).map(fromServer);
  const included = sessions.filter((entry) => !entry.dryRun);
  const sus = susSummary(sessions);
  const notes = notesByTask(sessions);
  const finals = finalAnswers(sessions);

  return (
    <section className="grid gap-4" aria-label={t`Uploaded results`} data-testid="study-results">
      <header className="flex flex-wrap items-center gap-3">
        <span className="text-body-sm text-fg-dim" data-testid="study-results-count">
          {plural(included.length, { one: "# session counted", other: "# sessions counted" })},{" "}
          {plural(sessions.length - included.length, {
            one: "# dry run left out",
            other: "# dry runs left out",
          })}
        </span>
        <span className="grow" />
        <Button
          size="sm"
          onClick={() => save("study-results.json", "application/json", resultsJson(sessions))}
        >
          <Trans>Export JSON</Trans>
        </Button>
        <Button
          size="sm"
          onClick={() => save("study-attempts.csv", "text/csv", attemptsCsv(sessions))}
        >
          <Trans>Export CSV</Trans>
        </Button>
      </header>
      <QueryState label={t`uploaded sessions`} isPending={listing.isPending} error={listing.error}>
        <h3 className="font-semibold text-fg">
          <Trans>Per task</Trans>
        </h3>
        <MetricTable rows={taskTable(sessions)} testId="study-results-tasks" first={t`Task`} />

        <h3 className="font-semibold text-fg">
          <Trans>Per participant</Trans>
        </h3>
        <MetricTable
          rows={participantTable(sessions)}
          testId="study-results-participants"
          first={t`Participant`}
          sus
        />

        <div className="grid gap-1" data-testid="study-results-sus">
          <h3 className="font-semibold text-fg">
            <Trans>SUS</Trans>
          </h3>
          <p className="font-mono text-body-sm text-fg">
            {sus.rows.map((row) => `${row.participant} ${row.score}`).join(", ") || dash}
          </p>
          <p className="text-body-sm text-fg" data-testid="study-results-sus-mean">
            <Trans>Mean {decimal(sus.mean)}</Trans>
          </p>
        </div>

        <div className="grid gap-3" data-testid="study-results-notes">
          <h3 className="font-semibold text-fg">
            <Trans>Notes by task</Trans>
          </h3>
          {notes.map((group) => (
            <div key={group.taskId} className="grid gap-1" data-testid={`notes-${group.taskId}`}>
              <p className="font-semibold text-body-sm text-fg">{group.title}</p>
              <NoteList notes={group.like} label={<Trans>Liked</Trans>} />
              <NoteList notes={group.dislike} label={<Trans>Disliked</Trans>} />
              <NoteList notes={group.recommend} label={<Trans>Recommended</Trans>} />
            </div>
          ))}
        </div>

        <div className="grid gap-2" data-testid="study-results-final">
          <h3 className="font-semibold text-fg">
            <Trans>Final open answers</Trans>
          </h3>
          {finals.map((row) => (
            <dl key={row.participant} className="grid grid-cols-[10rem_1fr] gap-x-3 text-body-sm">
              <dt className="font-mono text-fg-dim">{row.participant}</dt>
              <dd />
              <dt className="text-fg-dim">
                <Trans>Liked</Trans>
              </dt>
              <dd className="text-fg">{row.like || dash}</dd>
              <dt className="text-fg-dim">
                <Trans>Disliked</Trans>
              </dt>
              <dd className="text-fg">{row.dislike || dash}</dd>
              <dt className="text-fg-dim">
                <Trans>Expected but missing</Trans>
              </dt>
              <dd className="text-fg">{row.missing || dash}</dd>
              <dt className="text-fg-dim">
                <Trans>Recommended</Trans>
              </dt>
              <dd className="text-fg">{row.recommend || dash}</dd>
            </dl>
          ))}
        </div>

        <RoundCompare sessions={sessions} />
      </QueryState>
    </section>
  );
}
