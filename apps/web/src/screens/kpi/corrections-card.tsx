import { Trans, useLingui } from "@lingui/react/macro";
import { useGetAiCorrections } from "@parfocal/api-client";
import { failedToLoad, LoadFailed } from "../load-failed.tsx";
import { okData } from "../placeholder.tsx";
import { BarRow, TimingPanel } from "./timing-parts.tsx";

const monthLabel = (month: string) =>
  new Intl.DateTimeFormat(undefined, { month: "short", year: "numeric", timeZone: "UTC" }).format(
    new Date(month),
  );

export function CorrectionsCard() {
  const { t } = useLingui();
  const query = useGetAiCorrections();
  const months = okData(query.data)?.months ?? [];
  return (
    <TimingPanel
      title={t`AI corrections per hundred nuclei`}
      lead={t`How many AI nuclei reviewers changed or deleted for every hundred they checked, by month.`}
      testId="corrections-card"
    >
      {failedToLoad(query) ? (
        <LoadFailed title={<Trans>AI corrections could not load</Trans>} queries={[query]} />
      ) : months.length === 0 ? (
        <p className="m-0 text-body-sm text-fg-faint" data-testid="corrections-empty">
          {t`No AI nuclei have been reviewed yet.`}
        </p>
      ) : (
        <ul className="m-0 grid list-none p-0">
          {months.map((item) => (
            <BarRow
              key={item.month}
              testId={`corrections-${item.month.slice(0, 7)}`}
              valueTestId="corrections-value"
              label={monthLabel(item.month)}
              share={item.per_hundred / 100}
              value={item.per_hundred.toFixed(1)}
              barLabel={t`${item.corrections} corrections in ${item.nuclei_reviewed} nuclei`}
            />
          ))}
        </ul>
      )}
    </TimingPanel>
  );
}
