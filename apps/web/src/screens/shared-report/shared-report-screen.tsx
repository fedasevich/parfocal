import type { MessageDescriptor } from "@lingui/core";
import { msg, t } from "@lingui/core/macro";
import { Trans, useLingui } from "@lingui/react/macro";
import {
  ApiError,
  type SharedCount,
  type SharedEvaluation,
  type SharedReport,
  useGetSharedReport,
} from "@parfocal/api-client";
import { Banner } from "@parfocal/ui/components/banner";
import { CountBars, MetricTiles } from "@parfocal/ui/components/evaluation-report";
import { PageTitle } from "@parfocal/ui/components/page-header";
import { SkeletonPanel } from "@parfocal/ui/components/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@parfocal/ui/components/table";
import { StatusTag } from "@parfocal/ui/components/tag";
import { Zone, ZoneTitleTag } from "@parfocal/ui/components/zone";
import { lazyText } from "@parfocal/ui/lib/lazy-text";
import type { ReactNode } from "react";
import {
  answerSpread,
  opinionRows,
  percentWithInterval,
  reasonRows,
  sharedTiles,
  withInterval,
} from "../evaluation/numbers.ts";
import { failedToLoad, LoadFailed } from "../load-failed.tsx";
import { okData } from "../placeholder.tsx";
import { SharedCountTable } from "./shared-count.tsx";

const longDay = (iso: string) =>
  new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });

const kindName: Record<string, string> = lazyText(() => ({ region: t`Regions`, cell: t`Cells` }));

const refusals: Record<number, { title: MessageDescriptor; body: MessageDescriptor }> = {
  404: {
    title: msg`This link does not lead to a report`,
    body: msg`Check that the whole link was copied, or ask the person who shared it for a new one.`,
  },
  410: {
    title: msg`This link was revoked or has expired`,
    body: msg`Ask the person who shared it for a new link.`,
  },
  429: {
    title: msg`This link was opened too often just now`,
    body: msg`Wait a minute and open it again.`,
  },
};

const unknownRefusal = {
  title: msg`The report could not be loaded`,
  body: msg`Try again in a moment.`,
};

function Shell({ children }: { children: ReactNode }) {
  return (
    <main className="mx-auto grid w-full max-w-6xl content-start gap-6 px-4 py-8 sm:px-8">
      <ZoneTitleTag value="h2">{children}</ZoneTitleTag>
    </main>
  );
}

function NumberTable({
  label,
  head,
  rows,
}: {
  label: string;
  head: string[];
  rows: { key: string; cells: (string | number)[] }[];
}) {
  return (
    <Table scrollLabel={label} aria-label={label}>
      <TableHeader>
        <TableRow>
          {head.map((name, index) => (
            <TableHead key={name} scope="col" className={index === 0 ? undefined : "text-right"}>
              {name}
            </TableHead>
          ))}
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((row) => (
          <TableRow key={row.key}>
            {head.map((name, index) => (
              <TableCell key={name} kind={index === 0 ? "text" : "number"} className="text-fg">
                {row.cells[index]}
              </TableCell>
            ))}
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

function CountReport({ shared, count }: { shared: SharedReport; count: SharedCount }) {
  return (
    <Shell>
      <header className="grid gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <StatusTag tone="research">
            <Trans>Research output</Trans>
          </StatusTag>
          <StatusTag>
            <Trans>Read-only</Trans>
          </StatusTag>
        </div>
        <PageTitle>{shared.task_name}</PageTitle>
        <p className="m-0 text-body-sm text-fg-dim">
          <Trans>
            {shared.project_name} · count of stained cells · this link works until{" "}
            {longDay(shared.expires_at)}
          </Trans>
        </p>
      </header>
      <SharedCountTable count={count} />
    </Shell>
  );
}

function Report({ shared }: { shared: SharedReport }) {
  if (shared.count != null) return <CountReport shared={shared} count={shared.count} />;
  return shared.evaluation == null ? null : (
    <EvaluationReport shared={shared} evaluation={shared.evaluation} />
  );
}

function EvaluationReport({
  shared,
  evaluation,
}: {
  shared: SharedReport;
  evaluation: SharedEvaluation;
}) {
  const { t } = useLingui();
  const drawn = evaluation.ai_result === false;
  const reasons = reasonRows(evaluation);
  const opinions = opinionRows(evaluation);
  const classes = [
    ...evaluation.overall.map((row) => ({
      key: `all-${row.kind}`,
      label: `All ${(kindName[row.kind] ?? row.kind).toLowerCase()}`,
      row,
    })),
    ...evaluation.classes.map((row) => ({
      key: `${row.kind}-${row.class_name}`,
      label: row.class_name,
      row,
    })),
  ];
  return (
    <Shell>
      <header className="grid gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <StatusTag tone="research">
            <Trans>Research output</Trans>
          </StatusTag>
          <StatusTag>
            <Trans>Read-only</Trans>
          </StatusTag>
          {shared.pinned && shared.version != null ? (
            <StatusTag tone="accent">
              <Trans>Evaluation v{shared.version}, as signed</Trans>
            </StatusTag>
          ) : null}
          {evaluation.sample ? (
            <StatusTag tone="warn">
              <Trans>Sample data</Trans>
            </StatusTag>
          ) : null}
        </div>
        <PageTitle>{shared.task_name}</PageTitle>
        <p className="m-0 text-body-sm text-fg-dim">
          <Trans>
            {shared.project_name} · evaluation report · this link works until{" "}
            {longDay(shared.expires_at)}
          </Trans>
        </p>
        {shared.pinned && shared.version != null ? (
          <p className="m-0 text-body-sm text-fg-dim" data-testid="pinned-version">
            <Trans>
              This link shows evaluation version {shared.version}
              {shared.signed_at ? ` signed ${longDay(shared.signed_at)}` : ""}. Its numbers do not
              change when the report is changed or signed again.
            </Trans>
          </p>
        ) : null}
      </header>
      <MetricTiles variant="panel" tiles={sharedTiles(evaluation)} />
      <Zone title={t`Decisions`}>
        <p className="m-0 text-body-sm text-fg-dim">
          {answerSpread(evaluation) || t`No decisions yet.`}
        </p>
      </Zone>
      {drawn ? (
        <p className="m-0 text-body-sm text-fg-dim">
          <Trans>This task reviews drawn outlines, so no AI result is scored.</Trans>
        </p>
      ) : (
        <Zone title={t`Precision and sensitivity`}>
          <NumberTable
            label={t`Precision and sensitivity`}
            head={[
              t`Class`,
              t`True positives`,
              t`False positives`,
              t`False negatives`,
              t`Not sure`,
              t`Precision`,
              t`Sensitivity`,
              "F1",
            ]}
            rows={classes.map(({ key, label, row }) => ({
              key,
              cells: [
                label,
                row.true_positives,
                row.false_positives,
                row.false_negatives,
                row.unsure,
                withInterval(row.precision.value, row.precision.interval),
                withInterval(row.sensitivity.value, row.sensitivity.interval),
                withInterval(row.f1, row.f1_interval),
              ],
            }))}
          />
        </Zone>
      )}
      <Zone title={t`Agreement between reviewers`}>
        <NumberTable
          label={t`Agreement between reviewers`}
          head={[t`Pair`, "Cohen's κ", t`Objects`]}
          rows={evaluation.kappa.map((pair) => ({
            key: `${pair.first}-${pair.second}`,
            cells: [
              t`${pair.first} and ${pair.second}`,
              withInterval(pair.value, pair.interval),
              pair.objects,
            ],
          }))}
        />
        <p className="m-0 text-body-sm text-fg-dim">
          <Trans>
            Mean κ {withInterval(evaluation.mean_kappa, evaluation.mean_kappa_interval)} · Fleiss κ{" "}
            {withInterval(evaluation.fleiss_kappa, evaluation.fleiss_kappa_interval)} · cells agreed
            between reviewers {percentWithInterval(evaluation.cell_agreement_between_reviewers)}
          </Trans>
        </p>
      </Zone>
      {!drawn && Object.keys(evaluation.dice).length ? (
        <Zone title={t`Dice`}>
          <NumberTable
            label={t`Dice`}
            head={[t`Class`, t`Dice`]}
            rows={Object.entries(evaluation.dice).map(([name, rate]) => ({
              key: name,
              cells: [name, withInterval(rate.value, rate.interval)],
            }))}
          />
        </Zone>
      ) : null}
      {reasons.length ? (
        <Zone title={t`Why reviewers disagreed`}>
          <CountBars rows={reasons} />
        </Zone>
      ) : null}
      {opinions.length ? (
        <Zone title={t`Opinion scores`}>
          <CountBars rows={opinions} />
        </Zone>
      ) : null}
      <p className="m-0 text-caption text-fg-dim">
        <Trans>
          Shared from Parfocal. This page shows numbers only: no slides, images, names or comments.
        </Trans>
      </p>
    </Shell>
  );
}

export function SharedReportScreen({ token }: { token: string }) {
  const { t } = useLingui();

  const query = useGetSharedReport(token, { query: { retry: false, refetchOnWindowFocus: false } });
  const shared = okData(query.data);
  if (shared) return <Report shared={shared} />;
  const refused = query.error instanceof ApiError && refusals[query.error.status] !== undefined;
  if (!refused && failedToLoad(query)) {
    return (
      <Shell>
        <PageTitle>
          <Trans>Shared report</Trans>
        </PageTitle>
        <LoadFailed title={t(unknownRefusal.title)} queries={[query]} />
      </Shell>
    );
  }
  if (!query.error) {
    return (
      <Shell>
        <SkeletonPanel label={t`Loading the report`} sections={4} />
      </Shell>
    );
  }
  const status = query.error instanceof ApiError ? query.error.status : 0;
  const refusal = refusals[status] ?? unknownRefusal;
  return (
    <Shell>
      <PageTitle>
        <Trans>Shared report</Trans>
      </PageTitle>
      <Banner tone="warn">
        <span className="grid gap-1">
          <b>{t(refusal.title)}</b>
          <span>{t(refusal.body)}</span>
        </span>
      </Banner>
    </Shell>
  );
}
