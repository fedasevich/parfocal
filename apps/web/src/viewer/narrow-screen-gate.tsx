import { Trans, useLingui } from "@lingui/react/macro";
import { Button } from "@parfocal/ui/components/button";
import { useNavigate } from "@tanstack/react-router";
import { type ReactNode, useEffect, useState, useSyncExternalStore } from "react";
import { isTyping } from "../keys/registry.ts";
import { IssuePage } from "../shell/issue-pages.tsx";

export const narrowScreenQuery = "(max-width: 767px)";

const subscribe = (notify: () => void) => {
  if (typeof window.matchMedia !== "function") return () => {};
  const media = window.matchMedia(narrowScreenQuery);
  media.addEventListener("change", notify);
  return () => media.removeEventListener("change", notify);
};

const read = () =>
  typeof window.matchMedia === "function" && window.matchMedia(narrowScreenQuery).matches;

export function useNarrowScreen(): boolean {
  return useSyncExternalStore(subscribe, read, () => false);
}

const restingViewer = "pointer-events-none invisible fixed inset-0 min-w-3xl";

const isPaletteKey = (event: KeyboardEvent) =>
  (event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k";

const isInDialog = (target: EventTarget | null) =>
  target instanceof Element && target.closest('[role="dialog"]') !== null;

function RestingKeys() {
  useEffect(() => {
    const rest = (event: KeyboardEvent) => {
      if (!read() || isPaletteKey(event) || isTyping(event.target) || isInDialog(event.target))
        return;
      event.stopImmediatePropagation();
    };
    window.addEventListener("keydown", rest, true);
    return () => window.removeEventListener("keydown", rest, true);
  }, []);
  return null;
}

export function NarrowScreenGate({ children }: { children: ReactNode }) {
  const narrow = useNarrowScreen();
  const [opened, setOpened] = useState(!narrow);
  if (!narrow && !opened) setOpened(true);
  return (
    <>
      <RestingKeys />
      {opened ? (
        <div className={narrow ? restingViewer : "contents"} inert={narrow}>
          {children}
        </div>
      ) : null}
      {narrow ? <NarrowScreenNotice /> : null}
    </>
  );
}

function NarrowScreenNotice() {
  const { t } = useLingui();
  const navigate = useNavigate();
  return (
    <IssuePage
      testId="narrow-screen-notice"
      icon="monitor"
      title={t`Review needs a wider screen`}
      happened={t`The slide, its objects and the decision panel do not fit on a phone screen.`}
      stillWorks={t`Open this task on a tablet or a computer. Everything you decided so far is saved.`}
      actions={
        <Button variant="primary" onClick={() => void navigate({ to: "/my-work" })}>
          <Trans>Back to My work</Trans>
        </Button>
      }
    />
  );
}
