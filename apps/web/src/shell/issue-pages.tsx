import { Trans, useLingui } from "@lingui/react/macro";
import { Banner } from "@parfocal/ui/components/banner";
import { Button } from "@parfocal/ui/components/button";
import { Icon, type IconName } from "@parfocal/ui/components/icon";
import { PageTitle } from "@parfocal/ui/components/page-header";
import { useNavigate } from "@tanstack/react-router";
import type { ReactNode } from "react";

type IssuePageProps = {
  icon: IconName;
  title: string;
  happened: ReactNode;
  stillWorks?: ReactNode;
  actions?: ReactNode;
  testId: string;
};

export function IssuePage({ icon, title, happened, stillWorks, actions, testId }: IssuePageProps) {
  return (
    <main data-testid={testId} className="mx-auto flex max-w-xl flex-col gap-4 px-6 py-16 text-fg">
      <Icon name={icon} size="lg" className="text-fg-dim" />
      <PageTitle>{title}</PageTitle>
      <Banner inline tone="info" icon={icon}>
        {happened}
      </Banner>
      {stillWorks ? <p className="m-0 text-body text-fg-dim">{stillWorks}</p> : null}
      {actions ? <div className="flex flex-wrap items-center gap-3">{actions}</div> : null}
    </main>
  );
}

export function GoHome({ primary = false }: { primary?: boolean }) {
  const navigate = useNavigate();
  return (
    <Button variant={primary ? "primary" : "secondary"} onClick={() => void navigate({ to: "/" })}>
      <Trans>Go home</Trans>
    </Button>
  );
}

export function NotFoundPage() {
  const { t } = useLingui();
  return (
    <IssuePage
      testId="issue-not-found"
      icon="search"
      title={t`Page not found`}
      happened={t`This page does not exist, or it was moved or deleted.`}
      stillWorks={t`Everything else in Parfocal works and nothing was changed.`}
      actions={<GoHome primary />}
    />
  );
}

export function ServerErrorPage({ reference }: { reference?: string }) {
  const { t } = useLingui();
  return (
    <IssuePage
      testId="issue-server-error"
      icon="warn"
      title={t`Something went wrong on our side`}
      happened={
        reference ? (
          <Trans>The page could not be shown. Reference {reference}.</Trans>
        ) : (
          <Trans>The page could not be shown.</Trans>
        )
      }
      stillWorks={t`What you already saved is safe, and other pages still work.`}
      actions={
        <>
          <Button variant="primary" onClick={() => window.location.reload()}>
            <Trans>Try again</Trans>
          </Button>
          <GoHome />
        </>
      }
    />
  );
}

export function SessionExpiredPage({
  hours,
  lastSaved,
  onSignIn,
}: {
  hours: number;
  lastSaved?: string;
  onSignIn: () => void;
}) {
  const { t } = useLingui();
  return (
    <IssuePage
      testId="issue-session-expired"
      icon="clock"
      title={t`Your session ended`}
      happened={t`Your session ended after ${hours} hours.`}
      stillWorks={
        lastSaved === undefined
          ? t`Everything you saved is kept.`
          : t`Everything you saved is kept. Your last save was ${lastSaved}.`
      }
      actions={
        <Button variant="primary" onClick={onSignIn}>
          <Trans>Sign in to go on</Trans>
        </Button>
      }
    />
  );
}

export function NoAccessPage({
  projectName,
  ownerName,
  asked,
  asking = false,
  onAsk,
}: {
  projectName?: string;
  ownerName: string;
  asked: boolean;
  asking?: boolean;
  onAsk: () => void;
}) {
  const { t } = useLingui();
  return (
    <IssuePage
      testId="issue-no-access"
      icon="lock"
      title={
        projectName === undefined ? t`No access to this project` : t`No access to ${projectName}`
      }
      happened={
        projectName === undefined
          ? t`You are not a member of this project. Its owner is ${ownerName}.`
          : t`You are not a member of ${projectName}. Its owner is ${ownerName}.`
      }
      stillWorks={t`Your other projects and your work are not affected.`}
      actions={
        <>
          {asked ? (
            <Button variant="primary" disabled>
              <Icon name="check" />
              <Trans>Asked {ownerName}</Trans>
            </Button>
          ) : (
            <Button variant="primary" busy={asking} onClick={onAsk}>
              <Trans>Ask for access</Trans>
            </Button>
          )}
          <GoHome />
        </>
      }
    />
  );
}
