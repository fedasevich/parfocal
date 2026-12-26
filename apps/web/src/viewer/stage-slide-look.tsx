import { useLingui } from "@lingui/react/macro";
import {
  resetSlideLook,
  SlideLookRows,
  slideLookChanged,
} from "@parfocal/ui/components/brightness-popover";
import { useEffect } from "react";
import { LookZone } from "./look-zone.tsx";
import { useSlideLook } from "./slide-look.ts";
import type { ViewerEngine } from "./viewer-engine.ts";

export function SlideLookLink({
  engine,
  taskId,
}: {
  engine: ViewerEngine;
  taskId: string | undefined;
}) {
  const { brightness, contrast } = useSlideLook(taskId);
  useEffect(() => engine.setSlideBrightness(brightness), [engine, brightness]);
  useEffect(() => engine.setSlideContrast(contrast), [engine, contrast]);
  return null;
}

export function SlideLookZone({ taskId }: { taskId: string | undefined }) {
  const { t } = useLingui();
  const look = useSlideLook(taskId);
  return (
    <LookZone
      title={t`Slide light`}
      sub={t`Changes how slides look to you on this device, never the file.`}
      resetLabel={t`Reset slide light`}
      changed={slideLookChanged(look)}
      onReset={() => resetSlideLook(look)}
      testId="display-slide-look"
    >
      <SlideLookRows look={look} />
    </LookZone>
  );
}
