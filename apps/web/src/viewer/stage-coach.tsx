import { Trans, useLingui } from "@lingui/react/macro";
import { Button } from "@parfocal/ui/components/button";
import { CoachTip } from "../screens/review/guided-parts.tsx";

export function StageCoachOnSlide({ object, drawn }: { object: string; drawn: boolean }) {
  return (
    <div data-testid="stage-coach" className="pointer-events-none absolute inset-0 z-5">
      <CoachTip n={1} className="absolute top-4 left-4 w-75">
        {drawn ? (
          <Trans>A person drew this. It is outlined in white.</Trans>
        ) : (
          <Trans>The AI found this. It is outlined in white.</Trans>
        )}
      </CoachTip>
      <CoachTip n={2} className="absolute bottom-20 left-4 w-85">
        <Trans>
          Hold Space and drag to move around. Scroll or use + and − to zoom. Back to {object} brings
          you back.
        </Trans>
      </CoachTip>
    </div>
  );
}

export function StageCoachAnswerTip({ keys }: { keys: string[] }) {
  const { t } = useLingui();
  const keyList = keys.join(", ").replace(/, ([^,]*)$/, t` or $1`);
  return (
    <CoachTip n={3}>
      <Trans>Answer with one of the buttons, or press {keyList}.</Trans>
    </CoachTip>
  );
}

export function StageCoachAgain({ onOpen }: { onOpen: () => void }) {
  return (
    <Button variant="ghost" size="sm" className="w-fit px-0" onClick={onOpen}>
      <Trans>How guided review works</Trans>
    </Button>
  );
}

function scrollToTop(inside: HTMLElement) {
  for (let box = inside.parentElement; box; box = box.parentElement) box.scrollTop = 0;
}

export function StageCoachStepTip({ onStart }: { onStart: () => void }) {
  return (
    <div className="grid gap-3">
      <CoachTip n={4}>
        <Trans>
          The next open object comes by itself. Previous and Next take you back to any of them.
        </Trans>
      </CoachTip>
      <Button
        variant="primary"
        size="lg"
        className="w-fit"
        onClick={(event) => {
          scrollToTop(event.currentTarget);
          onStart();
        }}
      >
        <Trans>Got it, start</Trans>
      </Button>
    </div>
  );
}
