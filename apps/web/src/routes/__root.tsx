import { createRootRoute, Outlet, useMatches } from "@tanstack/react-router";
import { Suspense } from "react";
import { FeedbackHost } from "../feedback/feedback-host.tsx";
import { useAppliedLocale } from "../i18n/app-i18n.tsx";
import { KeyBindingsProvider } from "../keys/keycap-bindings.tsx";
import { LabKey } from "../lab/lab-key.tsx";
import { SessionLock } from "../session/session-lock.tsx";
import { useSignedInArea } from "../session/signed-in-area.ts";
import { CommandPalette } from "../shell/command-palette.tsx";
import { useAppliedDensity } from "../shell/density.ts";
import { GlobalShell } from "../shell/global-shell.tsx";
import { NotFoundPage, ServerErrorPage } from "../shell/issue-pages.tsx";
import { lazyPart } from "../shell/lazy-part.ts";
import { useAppliedLengthUnits } from "../shell/length-units-setting.ts";
import { useAppliedOutlineMode } from "../shell/outline-mode-setting.ts";
import { overlaySearch } from "../shell/overlays.ts";
import { useReadingReport } from "../shell/reading-report.ts";
import { RouteProgress } from "../shell/route-progress.tsx";
import { SettingsKey } from "../shell/settings-key.tsx";
import { SettingsOverlayHost } from "../shell/settings-overlay.tsx";
import { inGlobalShell } from "../shell/shell-routes.ts";
import { ShortcutsKey } from "../shell/shortcuts-key.tsx";
import { SurveyHost } from "../shell/survey-host.tsx";
import { useParticipantRun } from "../study/participant-run.ts";
import { insideTaskWindow } from "../study/study-window.ts";
import { useAnalyticsConsentSync } from "../telemetry/consent-sync.ts";
import { useRememberReturnPage } from "../viewer/use-return-page.ts";

const HelpHost = lazyPart(() => import("../help/help-host.tsx"));
const AppTourHost = lazyPart(() => import("../app-tour/tour-host.tsx"));
const PageTitle = lazyPart(() => import("../shell/page-title.ts"));
const StudyGuardHost = lazyPart(() => import("../study/study-guard-host.tsx"));
const ParticipantHost = lazyPart(() => import("../study/participant-host.tsx"));

export const Route = createRootRoute({
  validateSearch: overlaySearch,
  component: Root,
  notFoundComponent: NotFoundPage,
  errorComponent: ServerErrorPage,
});

function Root() {
  return (
    <SessionLock>
      <RootContent />
    </SessionLock>
  );
}

function RootContent() {
  const inShell = useMatches({
    select: (matches) => matches.some(inGlobalShell),
  });
  const signedIn = useSignedInArea();
  const studyRun = useParticipantRun();
  useAppliedDensity();
  useAppliedLocale();
  useAppliedLengthUnits();
  useAppliedOutlineMode();
  useReadingReport();
  useAnalyticsConsentSync();
  useRememberReturnPage();
  const guardedWindow = insideTaskWindow();
  const page = inShell ? (
    <GlobalShell>
      <Outlet />
    </GlobalShell>
  ) : (
    <Outlet />
  );
  return (
    <KeyBindingsProvider>
      <RouteProgress />
      {guardedWindow ? (
        <Suspense fallback={null}>
          <StudyGuardHost />
          {page}
        </Suspense>
      ) : (
        page
      )}
      <CommandPalette />
      <ShortcutsKey />
      <SettingsKey />
      <SettingsOverlayHost />
      <LabKey />
      <FeedbackHost />
      {!guardedWindow && studyRun?.phase === "task" ? (
        <Suspense fallback={null}>
          <StudyGuardHost />
        </Suspense>
      ) : null}
      {studyRun?.sessionId !== undefined && studyRun.phase !== "done" ? (
        <Suspense fallback={null}>
          <ParticipantHost />
        </Suspense>
      ) : null}
      <Suspense fallback={null}>
        <PageTitle />
      </Suspense>
      <SurveyHost />
      {signedIn ? (
        <Suspense fallback={null}>
          <HelpHost />
          <AppTourHost />
        </Suspense>
      ) : null}
    </KeyBindingsProvider>
  );
}
