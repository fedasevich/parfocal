import { Trans, useLingui } from "@lingui/react/macro";
import { SmallModal } from "@parfocal/ui/components/small-modal";
import { useShortTour } from "../app-tour/use-short-tour.ts";
import { destinations } from "../shell/destinations.ts";
import { useGoTo } from "../shell/router-link.tsx";
import { helpTopics } from "./help-topics.ts";
import { allReleases, appVersion } from "./release-notes-source.ts";
import { ToolHintsSection } from "./tool-hints-section.tsx";
import { resumeIndex } from "./tour-progress.ts";
import { closeHelp, useHelpOpen } from "./tour-state.ts";
import { useSavedTour } from "./use-saved-tour.ts";

export function HelpDialog() {
  const { t } = useLingui();

  const open = useHelpOpen();
  const goTo = useGoTo();
  const place = resumeIndex(useSavedTour().progress);
  const { start, starting } = useShortTour();
  return (
    <SmallModal
      open={open}
      onOpenChange={(next) => {
        if (!next) closeHelp();
      }}
      title={t`Help`}
      width={720}
      subtitle={t`Short answers, the shortcut sheet, the tour and what changed.`}
      primaryLabel={place > 0 ? t`Resume the tour` : t`Take the tour`}
      primaryBusy={starting}
      onPrimary={() => void start(place)}
      cancelLabel={t`Close`}
      onCancel={closeHelp}
      secondaryAction={
        <button
          type="button"
          className="text-body-sm text-accent underline"
          onClick={() => {
            closeHelp();
            void goTo(destinations.settings("shortcuts"));
          }}
        >
          <Trans>Open the shortcut sheet</Trans>
        </button>
      }
    >
      <div className="grid gap-4">
        <dl className="grid gap-2 text-body-sm">
          {helpTopics.map((topic) => (
            <div key={topic.title}>
              <dt className="font-medium text-fg">{topic.title}</dt>
              <dd className="text-fg-dim">{topic.text}</dd>
            </div>
          ))}
        </dl>
        <p className="text-body-sm text-fg-dim">
          <Trans>
            The tour is short, follows your role and keeps your place when you stop. Tour of the app
            in the account menu shows every screen, chapter by chapter.
          </Trans>
        </p>
        <ToolHintsSection />
        <section aria-labelledby="whats-new-heading" className="grid gap-2 text-body-sm">
          <h3 id="whats-new-heading" className="font-medium text-fg">
            <Trans>What's new</Trans>
          </h3>
          <p data-testid="app-version" className="font-medium text-fg">
            <Trans>You are running {appVersion}</Trans>
          </p>
          {allReleases.map((release, index) => (
            <details key={release.version} open={index === 0}>
              <summary className="cursor-pointer text-fg-dim">
                <h4 className="inline">
                  {release.version} ({release.date})
                </h4>
              </summary>
              <ul className="list-disc pl-5 text-fg-dim">
                {release.notes.map((note) => (
                  <li key={note}>{note}</li>
                ))}
              </ul>
            </details>
          ))}
        </section>
      </div>
    </SmallModal>
  );
}
