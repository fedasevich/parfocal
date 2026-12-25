import { useRouter } from "@tanstack/react-router";
import { createContext, useContext, useLayoutEffect, useState } from "react";
import { useBindings } from "../keys/personal-keys.ts";
import { useHotkeys } from "../keys/use-hotkeys.ts";

export type SlideStep = 1 | -1;

export type SlidePlace = {
  readonly slideId: string;
  readonly neighbour: (step: SlideStep) => string | undefined;
};

export type SlideSteps = {
  readonly press: (step: SlideStep) => void;
  readonly arrive: (slideId: string) => void;
  readonly settle: (place: SlidePlace | null) => void;
  readonly turnOff: () => () => void;
};

export function createSlideSteps(input: {
  readonly slideId: string;
  readonly open: (slideId: string) => void;
  readonly leadsTo: (slideId: string) => boolean;
}): SlideSteps {
  let current = input.slideId;
  let target: string | null = null;
  let place: SlidePlace | null = null;
  let waiting: SlideStep[] = [];
  let blockers = 0;
  const run = () => {
    while (target === null && place?.slideId === current) {
      const step = waiting.shift();
      if (step === undefined) return;
      const next = place.neighbour(step);
      if (next === undefined || next === current) continue;
      target = next;
      input.open(next);
    }
  };
  return {
    press(step) {
      if (blockers > 0) return;
      if (target !== null && !input.leadsTo(target)) {
        target = null;
        waiting = [];
      }
      waiting.push(step);
      run();
    },
    arrive(slideId) {
      if (slideId === current) return;
      if (slideId !== target) waiting = [];
      current = slideId;
      target = null;
      run();
    },
    settle(next) {
      place = next;
      run();
    },
    turnOff() {
      blockers += 1;
      waiting = [];
      return () => {
        blockers -= 1;
      };
    },
  };
}

export const SlideStepsContext = createContext<SlideSteps | null>(null);

const stepKeys = ["prevslide", "nextslide"];

export function useSlideSteps(
  slideId: string,
  open: (slideId: string) => void,
  enabled: boolean,
): SlideSteps {
  const router = useRouter();
  const [latest] = useState(() => ({ open }));
  const [steps] = useState(() =>
    createSlideSteps({
      slideId,
      open: (next) => latest.open(next),
      leadsTo: (next) => router.latestLocation.pathname.includes(next),
    }),
  );
  useLayoutEffect(() => {
    latest.open = open;
  }, [latest, open]);
  useLayoutEffect(() => steps.arrive(slideId), [steps, slideId]);
  const bindings = useBindings(["viewer"], stepKeys, enabled);
  useHotkeys(bindings, ({ action }) => steps.press(action === "nextslide" ? 1 : -1));
  return steps;
}

export function useSlideStepsOff(off: boolean) {
  const steps = useContext(SlideStepsContext);
  useLayoutEffect(() => (off ? steps?.turnOff() : undefined), [steps, off]);
}

export function useSlidePlace(
  slideId: string,
  settled: boolean,
  previousId: string | undefined,
  nextId: string | undefined,
) {
  const steps = useContext(SlideStepsContext);
  useLayoutEffect(() => {
    if (!settled) return;
    steps?.settle({ slideId, neighbour: (step) => (step === 1 ? nextId : previousId) });
    return () => steps?.settle(null);
  }, [steps, slideId, settled, previousId, nextId]);
}
